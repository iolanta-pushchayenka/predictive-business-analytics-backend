import { test } from "vitest";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { saveForecastResult } from "../../src/services/history/forecastPersistence.service.js";

const analysisId = randomUUID();
const forecastId = randomUUID();

const result = {
    forecast: {
        dataQuality: {
            totalDays: 70,
            observedDays: 70,
            missingDays: 0,
            missingPercentage: 0
        },
        split: {
            trainDays: 49,
            validationDays: 10,
            testDays: 11
        },
        evaluation: {
            test: {
                regression: {
                    metrics: { mae: 0.123456789 }
                },
                naive: {
                    metrics: { mae: 6.9 }
                }
            }
        },
        finalForecast: {
            horizon: 2,
            model: {
                method: "OLS-SVD",
                intercept: 100,
                coefficients: [2],
                featureCount: 1
            },
            regression: [
                {
                    date: "2024-03-11",
                    predictedRevenue: 239.99999999999983
                },
                {
                    date: "2024-03-12",
                    predictedRevenue: 241.9999999999999
                }
            ],
            naive: [
                { date: "2024-03-11", predictedRevenue: 238 },
                { date: "2024-03-12", predictedRevenue: 238 }
            ],
            explainability: {
                method: "interventional-linear-shap",
                forecasts: []
            }
        }
    },
    metrics: {
        preparationMs: 1,
        forecastMs: 10,
        totalMs: 11
    },
    dataQuality: {
        issues: [{ value: "PRIVATE_DATA" }]
    }
};

// Mock only the Sequelize operations used by Forecast Persistence.
function mockDatabase(existing = null) {
    const calls = {
        created: null,
        points: null,
        destroyed: [],
        transactions: 0
    };

    const transaction = { LOCK: { UPDATE: "UPDATE" } };

    const db = {
        sequelize: {
            transaction: async (callback) => {
                calls.transactions += 1;
                return callback(transaction);
            }
        },
        Analysis: {
            findOne: async () => ({ id: analysisId })
        },
        Forecast: {
            findOne: async () => existing,
            destroy: async (options) => {
                calls.destroyed.push(["forecast", options]);
            },
            create: async (values) => {
                calls.created = values;
                return { id: forecastId, ...values };
            }
        },
        ForecastPoint: {
            destroy: async (options) => {
                calls.destroyed.push(["points", options]);
            },
            bulkCreate: async (values) => {
                calls.points = values;
            }
        }
    };

    return { db, calls };
}

test("saves forecast metadata and predictions", async () => {
    const { db, calls } = mockDatabase();

    const saved = await saveForecastResult({ analysisId, result }, db);

    assert.deepEqual(saved, {
        analysisId,
        forecastId,
        saved: true
    });

    assert.equal(calls.transactions, 1);
    assert.equal(calls.created.train_count, 49);
    assert.equal(calls.created.validation_count, 10);
    assert.equal(calls.created.test_count, 11);
    assert.equal(calls.created.model_mae, "0.123456789");

    assert.equal(calls.points.length, 2);
    assert.equal(calls.points[0].predicted_revenue, "239.99999999999983");
    assert.equal(calls.points[0].baseline_revenue, "238");
});

test("replaces a previous forecast", async () => {
    const { db, calls } = mockDatabase({
        id: randomUUID()
    });

    await saveForecastResult({ analysisId, result }, db);

    assert.deepEqual(
        calls.destroyed.map(([name]) => name),
        ["points", "forecast"]
    );
});

test("does not save raw Data Quality issues", async () => {
    const { db, calls } = mockDatabase();

    await saveForecastResult({ analysisId, result }, db);

    const serialized = JSON.stringify({
        forecast: calls.created,
        points: calls.points
    });

    assert.equal(serialized.includes("PRIVATE_DATA"), false);
    assert.equal(serialized.includes("issues"), false);

    assert.ok(calls.created.forecast_details.explainability);
});

test("rejects mismatched forecast dates", async () => {
    const { db } = mockDatabase();

    const invalid = structuredClone(result);

    invalid.forecast.finalForecast.naive[0].date = "2024-04-01";

    await assert.rejects(
        saveForecastResult({ analysisId, result: invalid }, db),
        (error) => error.statusCode === 422
    );
});

test("uses external transaction without opening a nested transaction", async () => {
    const { db, calls } = mockDatabase();

    const externalTransaction = {
        LOCK: { UPDATE: "UPDATE" }
    };

    // A nested transaction must not be opened.
    db.sequelize.transaction = async () => {
        throw new Error("Unexpected nested transaction");
    };

    const saved = await saveForecastResult(
        { analysisId, result },
        db,
        externalTransaction
    );

    assert.deepEqual(saved, {
        analysisId,
        forecastId,
        saved: true
    });

    assert.equal(calls.transactions, 0);
    assert.equal(calls.points.length, 2);
});

// Keep test MAE in relational columns without duplicating it in JSONB.
test("stores test MAE separately and preserves other evaluation metrics", async () => {
    const { db, calls } = mockDatabase();
    const input = structuredClone(result);

    input.forecast.evaluation.validation = {
        regression: {
            metrics: {
                mae: 1.5,
                rmse: 2.1,
                evaluatedCount: 10
            }
        },
        naive: {
            metrics: {
                mae: 4.5,
                rmse: 5.2,
                evaluatedCount: 10
            }
        }
    };

    input.forecast.evaluation.test.regression.metrics = {
        mae: 0.123456789,
        rmse: 0.25,
        evaluatedCount: 11
    };

    input.forecast.evaluation.test.naive.metrics = {
        mae: 6.9,
        rmse: 7.5,
        evaluatedCount: 11
    };

    await saveForecastResult({ analysisId, result: input }, db);

    // Check MAE values stored in the relational columns.
    assert.equal(calls.created.model_mae, "0.123456789");
    assert.equal(calls.created.baseline_mae, "6.9");

    const evaluation = calls.created.forecast_details.evaluation;

    // Validation MAE must remain available.
    assert.equal(evaluation.validation.regression.metrics.mae, 1.5);
    assert.equal(evaluation.validation.naive.metrics.mae, 4.5);

    // Test MAE must not be duplicated in JSONB.
    assert.deepEqual(evaluation.test.regression.metrics, {
        rmse: 0.25,
        evaluatedCount: 11
    });

    assert.deepEqual(evaluation.test.naive.metrics, {
        rmse: 7.5,
        evaluatedCount: 11
    });

    // The original analytics result must remain unchanged.
    assert.equal(
        input.forecast.evaluation.test.regression.metrics.mae,
        0.123456789
    );
    assert.equal(input.forecast.evaluation.test.naive.metrics.mae, 6.9);
});
