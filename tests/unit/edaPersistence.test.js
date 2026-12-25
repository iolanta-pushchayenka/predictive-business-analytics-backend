import { test } from "vitest";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { saveEdaResult } from "../../src/services/history/edaPersistence.service.js";

const analysisId = randomUUID();

// A minimal response using the real EDA API field names.
const result = {
    eda: {
        totalRevenue: "300.50",
        numberOfOrders: 2,
        uniqueCustomers: 2,
        averageOrderValue: "150.25",

        dailySales: [
            { date: "2026-01-01", revenue: 100.25 },
            { date: "2026-01-02", revenue: 200.25 }
        ],

        salesByCategory: [
            { category: "Books", revenue: 100.25 },
            { category: "Home", revenue: 200.25 }
        ],

        salesDistribution: [
            {
                range: "100–200",
                axisLabel: "200",
                min: 100,
                max: 200,
                count: 2
            }
        ],

        monthlySales: [],
        dailySalesByCategory: [],
        monthlySalesByCategory: [],
        salesPerformanceHeatmap: [],
        monthlyChanges: null,

        revenueConcentration: {
            status: "unavailable",
            reason: "insufficient_data"
        },

        correlationAnalysis: {
            status: "unavailable",
            reason: "insufficient_numeric_columns",
            columns: [],
            matrix: [],
            stats: {}
        }
    },

    dataQuality: {
        issues: [
            {
                recordNumber: 1,
                value: "PRIVATE_DATA"
            }
        ]
    },

    metrics: {
        preparationMs: 1,
        edaMs: 2,
        totalMs: 3
    }
};

// Mock database writes without connecting to PostgreSQL.
function mockDatabase() {
    const calls = {
        created: {},
        destroyed: [],
        transactions: 0
    };

    const transaction = { LOCK: { UPDATE: "UPDATE" } };

    const model = (name) => ({
        destroy: async (options) => {
            calls.destroyed.push({ name, options });
        },
        create: async (values) => {
            calls.created[name] = values;
        },
        bulkCreate: async (values) => {
            calls.created[name] = values;
        }
    });

    return {
        calls,
        db: {
            sequelize: {
                transaction: async (callback) => {
                    calls.transactions += 1;
                    return callback(transaction);
                }
            },
            Analysis: {
                findOne: async () => ({ id: analysisId })
            },
            KpiResult: model("kpi"),
            SalesTrendPoint: model("daily"),
            CategorySalesPoint: model("categories"),
            EdaDistributionBin: model("distribution")
        }
    };
}

test("saves EDA results in one transaction", async () => {
    const { db, calls } = mockDatabase();

    const saved = await saveEdaResult({ analysisId, result }, db);

    assert.deepEqual(saved, { analysisId, saved: true });
    assert.equal(calls.transactions, 1);
    assert.equal(calls.destroyed.length, 4);

    assert.equal(calls.created.kpi.total_revenue, "300.50");
    assert.equal(calls.created.daily.length, 2);
    assert.equal(calls.created.categories.length, 2);
    assert.equal(calls.created.distribution.length, 1);
});

test("preserves category order and distribution labels", async () => {
    const { db, calls } = mockDatabase();

    await saveEdaResult({ analysisId, result }, db);

    assert.equal(calls.created.categories[0].position, 0);
    assert.equal(calls.created.categories[1].position, 1);

    assert.equal(calls.created.distribution[0].range_label, "100–200");
    assert.equal(calls.created.distribution[0].axis_label, "200");
});

test("does not persist full Data Quality or raw input", async () => {
    const { db, calls } = mockDatabase();

    await saveEdaResult({ analysisId, result }, db);

    const serialized = JSON.stringify(calls.created);

    assert.equal(serialized.includes("PRIVATE_DATA"), false);
    assert.equal(serialized.includes("dataQuality"), false);

    const details = calls.created.kpi.eda_details;
    assert.equal(Object.keys(details).length, 8);
});

test("rejects a missing EDA result", async () => {
    const { db } = mockDatabase();

    await assert.rejects(
        saveEdaResult({ analysisId, result: {} }, db),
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

    const saved = await saveEdaResult(
        { analysisId, result },
        db,
        externalTransaction
    );

    assert.deepEqual(saved, { analysisId, saved: true });
    assert.equal(calls.transactions, 0);
    assert.equal(calls.created.daily.length, 2);
    assert.equal(calls.created.categories.length, 2);

    // Check that every delete operation uses the shared transaction.
    for (const call of calls.destroyed) {
        assert.equal(call.options.transaction, externalTransaction);
    }
});
