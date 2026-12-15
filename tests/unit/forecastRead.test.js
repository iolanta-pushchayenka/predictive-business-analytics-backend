import { describe, expect, it, vi } from "vitest";
import { readSavedForecast } from "../../src/services/history/forecastRead.service.js";

// Create mocked database records for forecast history.
function createDb() {
    return {
        Forecast: {
            findOne: vi.fn().mockResolvedValue({
                id: "forecast-1",
                train_count: 84,
                validation_count: 18,
                test_count: 18,
                horizon: 2,
                model_mae: "12.5",
                baseline_mae: "16.75",
                forecast_details: {
                    dataQuality: {
                        totalDays: 120,
                        observedDays: 120,
                        missingDays: 0,
                        missingPercentage: 0
                    },
                    evaluation: {
                        validation: {
                            regression: { metrics: { mae: 10 } },
                            naive: { metrics: { mae: 15 } }
                        },
                        test: {
                            regression: {
                                metrics: { rmse: 15, evaluatedCount: 18 }
                            },
                            naive: {
                                metrics: { rmse: 20, evaluatedCount: 18 }
                            }
                        }
                    },
                    model: {
                        method: "linear-regression",
                        intercept: 100,
                        coefficients: [2],
                        featureCount: 1
                    },
                    explainability: {
                        forecasts: [
                            { date: "2025-05-01" },
                            { date: "2025-05-02" }
                        ]
                    },
                    metrics: {
                        preparationMs: 2,
                        forecastMs: 8,
                        totalMs: 10
                    }
                }
            })
        },

        ForecastPoint: {
            findAll: vi.fn().mockResolvedValue([
                {
                    forecast_date: "2025-05-01",
                    predicted_revenue: "120.50",
                    baseline_revenue: "115.00"
                },
                {
                    forecast_date: "2025-05-02",
                    predicted_revenue: "125.25",
                    baseline_revenue: "115.00"
                }
            ])
        }
    };
}

describe("readSavedForecast", () => {
    it("restores predictions, model, MAE and SHAP", async () => {
        const db = createDb();

        const result = await readSavedForecast("analysis-1", db);
        const { forecast, metrics } = result;

        expect(forecast.split).toEqual({
            trainDays: 84,
            validationDays: 18,
            testDays: 18
        });

        expect(forecast.finalForecast.regression).toEqual([
            { date: "2025-05-01", predictedRevenue: 120.5 },
            { date: "2025-05-02", predictedRevenue: 125.25 }
        ]);

        expect(forecast.finalForecast.naive).toEqual([
            { date: "2025-05-01", predictedRevenue: 115 },
            { date: "2025-05-02", predictedRevenue: 115 }
        ]);

        expect(forecast.evaluation.test.regression.metrics).toEqual({
            rmse: 15,
            evaluatedCount: 18,
            mae: 12.5
        });

        expect(forecast.evaluation.test.naive.metrics.mae).toBe(16.75);

        expect(forecast.finalForecast.model.intercept).toBe(100);
        expect(forecast.finalForecast.explainability.forecasts).toHaveLength(2);
        expect(metrics.totalMs).toBe(10);

        expect(db.Forecast.findOne).toHaveBeenCalledWith({
            where: { analysis_id: "analysis-1" }
        });
    });

    it("returns null when the analysis has no forecast", async () => {
        const db = createDb();
        db.Forecast.findOne.mockResolvedValue(null);

        const result = await readSavedForecast("analysis-1", db);

        expect(result).toBeNull();
        expect(db.ForecastPoint.findAll).not.toHaveBeenCalled();
    });

    it("preserves null predictions and MAE values", async () => {
        const db = createDb();

        const saved = await db.Forecast.findOne();
        saved.model_mae = null;
        saved.baseline_mae = null;

        db.ForecastPoint.findAll.mockResolvedValue([
            {
                forecast_date: "2025-05-01",
                predicted_revenue: null,
                baseline_revenue: "115.00"
            }
        ]);

        const result = await readSavedForecast("analysis-1", db);

        expect(
            result.forecast.finalForecast.regression[0].predictedRevenue
        ).toBeNull();

        expect(
            result.forecast.evaluation.test.regression.metrics.mae
        ).toBeNull();

        expect(result.forecast.evaluation.test.naive.metrics.mae).toBeNull();
    });
});
