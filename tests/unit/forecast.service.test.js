import { beforeEach, describe, expect, it, vi } from "vitest";
import { AMOUNT_FORMATS, DATE_FORMATS, runForecast } from "analytics-core";
import { runForecastAnalysis } from "../../src/services/forecast.service.js";

vi.mock("analytics-core", { spy: true });

const request = {
    columns: ["Date", "Sales"],
    mapping: { date: "Date", amount: "Sales" },
    formats: { date: DATE_FORMATS.YMD_DASH, amount: AMOUNT_FORMATS.DOT }
};

// Generate daily sales with a known trend for the real core pipeline.
function dailyRows(days) {
    return Array.from({ length: days }, (_, day) => ({
        Date: new Date(Date.UTC(2024, 0, day + 1)).toISOString().slice(0, 10),
        Sales: String(100 + 2 * day)
    }));
}

describe("runForecastAnalysis", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("forecasts once from eligible rows and returns results and timings", () => {
        const rows = [
            ...dailyRows(70),
            { Date: "bad date", Sales: "999" },
            { Date: "2024-01-01", Sales: "-10" }
        ];
        const { forecast, dataQuality, metrics } = runForecastAnalysis({
            ...request,
            rows
        });

        expect(runForecast).toHaveBeenCalledTimes(1);
        const [preparedRows] = vi.mocked(runForecast).mock.calls[0];
        expect(preparedRows).toHaveLength(71);
        expect(preparedRows.at(-1)).toMatchObject({
            date: "2024-01-01",
            amount: "-10"
        });
        expect(forecast.finalForecast.regression).toHaveLength(7);
        expect(forecast.finalForecast.naive).toHaveLength(7);
        expect(forecast.finalForecast.regression[0].date).toBe("2024-03-11");
        for (const period of ["validation", "test"]) {
            for (const model of ["regression", "naive"]) {
                const { mae, rmse } =
                    forecast.evaluation[period][model].metrics;
                expect(Number.isFinite(mae)).toBe(true);
                expect(Number.isFinite(rmse)).toBe(true);
            }
        }
        expect(forecast.dataQuality.observedDays).toBe(70);
        expect(dataQuality.report.invalidDates).toBe(1);
        expect(dataQuality.integrity.status).toBe("passed");
        for (const time of Object.values(metrics)) {
            expect(Number.isFinite(time)).toBe(true);
            expect(time).toBeGreaterThanOrEqual(0);
        }
    });

    it("preserves shared preparation errors", () => {
        expect(() =>
            runForecastAnalysis({
                ...request,
                rows: dailyRows(1),
                mapping: { ...request.mapping, amount: "Unknown" }
            })
        ).toThrow("CSV column not found: Unknown");
        expect(runForecast).not.toHaveBeenCalled();
    });

    it("rejects a dataset with no eligible sales before invoking core", () => {
        expect(() =>
            runForecastAnalysis({
                ...request,
                rows: [{ Date: "invalid", Sales: "100" }]
            })
        ).toThrow(expect.objectContaining({ statusCode: 422 }));
        expect(runForecast).not.toHaveBeenCalled();
    });

    it.each([
        [dailyRows(46), "Time series is too short"],
        [
            [...dailyRows(49), { Date: "2024-03-10", Sales: "238" }],
            "No observed values available for evaluation"
        ]
    ])("maps unusable core forecast data to 422 (%#)", (rows, message) => {
        expect(() => runForecastAnalysis({ ...request, rows })).toThrow(
            expect.objectContaining({
                statusCode: 422,
                message: expect.stringContaining(message)
            })
        );
        expect(runForecast).toHaveBeenCalledTimes(1);
    });

    it("accepts exactly 1827 calendar days", () => {
        const rows = dailyRows(1827);
        const { forecast } = runForecastAnalysis({ ...request, rows });

        expect(forecast.dataQuality.totalDays).toBe(1827);
        expect(runForecast).toHaveBeenCalledTimes(1);
    }, 15000);

    it("rejects a sparse span over the limit before invoking core", () => {
        const dates = dailyRows(1828);
        const rows = [dates.at(-1), dates[0]];

        expect(() => runForecastAnalysis({ ...request, rows })).toThrow(
            expect.objectContaining({
                statusCode: 422,
                message: "Forecast history cannot exceed 1827 calendar days"
            })
        );
        expect(runForecast).not.toHaveBeenCalled();
    });

    it("returns real SHAP explanations with the final OLS forecast", () => {
        const { forecast } = runForecastAnalysis({
            ...request,
            rows: dailyRows(70)
        });

        const { finalForecast } = forecast;
        const { explainability } = finalForecast;

        // Check that the existing forecast structure is preserved.
        expect(finalForecast.regression).toHaveLength(7);
        expect(finalForecast.naive).toHaveLength(7);

        // Check that the new explainability results are available.
        expect(explainability.method).toBe("interventional-linear-shap");
        expect(explainability.backgroundSource).toBe(
            "final_ols_training_features"
        );

        expect(explainability.forecasts).toHaveLength(7);
        expect(explainability.featureImportance.features).toHaveLength(7);
        expect(explainability.featureImportance.sampleCount).toBe(7);

        // Check every local SHAP explanation against its OLS prediction.
        for (let i = 0; i < 7; i++) {
            const explanation = explainability.forecasts[i];
            const prediction = finalForecast.regression[i];

            const reconstructed =
                explanation.baseValue +
                explanation.contributions.reduce(
                    (sum, contribution) => sum + contribution,
                    0
                );

            expect(explanation.date).toBe(prediction.date);
            expect(explanation.contributions).toHaveLength(7);
            expect(explanation.backgroundSize).toBe(70);

            expect(explanation.prediction).toBeCloseTo(
                prediction.predictedRevenue,
                8
            );

            expect(reconstructed).toBeCloseTo(prediction.predictedRevenue, 8);
        }

        // Forecasting must still execute only once.
        expect(runForecast).toHaveBeenCalledTimes(1);
    });

    it("includes dates outside the eligible forecast rows in History", () => {
        const result = runForecastAnalysis({
            ...request,
            sessionKey: "history",
            rows: [...dailyRows(70), { Date: "2026-12-31", Sales: "" }]
        });
        expect(result.dateRange).toEqual({
            minDate: "2024-01-01",
            maxDate: "2026-12-31"
        });
    });
});
