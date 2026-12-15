import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { Analysis, Forecast, ForecastPoint } from "../../models/index.js";
import example from "../../docs/api/examples/forecast/success-response.json";

const base = { analysis_id: randomUUID(), train_count: 49, test_count: 11 };
const point = { forecast_id: randomUUID(), forecast_date: "2024-03-11" };
function sample() {
    const {
        forecast: {
            dataQuality,
            evaluation,
            finalForecast: { model, horizon, explainability }
        },
        metrics
    } = structuredClone(example);
    const model_mae = evaluation.test.regression.metrics.mae;
    const baseline_mae = evaluation.test.naive.metrics.mae;
    delete evaluation.test.regression.metrics.mae;
    delete evaluation.test.naive.metrics.mae;
    return {
        ...base,
        validation_count: 10,
        horizon,
        model_mae,
        baseline_mae,
        forecast_details: {
            dataQuality,
            evaluation,
            model,
            explainability,
            metrics
        }
    };
}

describe("Forecast history", () => {
    it("preserves associations and numeric precision", () => {
        expect(Forecast.associations.Analysis.target).toBe(Analysis);
        expect(Forecast.associations.ForecastPoints.target).toBe(ForecastPoint);
        expect(ForecastPoint.associations.Forecast.foreignKey).toBe(
            "forecast_id"
        );
        for (const attribute of [
            Forecast.rawAttributes.model_mae,
            Forecast.rawAttributes.baseline_mae,
            ForecastPoint.rawAttributes.predicted_revenue,
            ForecastPoint.rawAttributes.baseline_revenue
        ]) {
            expect(attribute.type.toSql()).toBe("DECIMAL");
            expect(attribute.allowNull).toBe(true);
        }
        expect(Forecast.rawAttributes.forecast_details.type.key).toBe("JSONB");
    });
    it("supports legacy rows and sparse evaluation windows", async () => {
        await Forecast.build({
            ...base,
            model_mae: 0,
            baseline_mae: null
        }).validate();
        await Forecast.build(sample()).validate();
        const data = sample();
        data.forecast_details.evaluation.validation.windows[0].naive.metrics =
            null;
        await Forecast.build(data).validate();
    });
    it("preserves missing, zero, signed and fractional values", async () => {
        for (const [predicted_revenue, baseline_revenue] of [
            [null, 0],
            [-1.00000000001, null],
            [1e-14, -12.01]
        ]) {
            await ForecastPoint.build({
                ...point,
                predicted_revenue,
                baseline_revenue
            }).validate();
        }
        await expect(ForecastPoint.build(point).validate()).rejects.toThrow();
        await expect(
            Forecast.build({ ...base, model_mae: -1 }).validate()
        ).rejects.toThrow();
    });
    it.each([
        (d) => {
            d.preparedRows = [];
        },
        (d) => {
            d.evaluation.test.regression.metrics.mae = 0;
        },
        (d) => {
            d.evaluation.validation.windows[0].naive.metrics = {};
        },
        (d) => {
            d.explainability.forecasts.pop();
        },
        (d) => {
            d.explainability.forecasts[0].contributions = ["1"];
        },
        (d) => {
            d.dataQuality.issues = [];
        },
        (d) => {
            delete d.model;
        }
    ])("rejects malformed or unexpected details %#", async (mutate) => {
        const data = sample();
        mutate(data.forecast_details);
        await expect(Forecast.build(data).validate()).rejects.toThrow(
            /forecast_details/
        );
    });
});
