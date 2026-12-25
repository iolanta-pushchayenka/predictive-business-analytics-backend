import { test } from "vitest";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { saveSegmentationResult } from "../../src/services/history/segmentationPersistence.service.js";

const analysisId = randomUUID();
const segmentationId = randomUUID();

const result = {
    segmentation: {
        customers: [
            {
                customerId: "PRIVATE_C1",
                recency: 10,
                frequency: 1,
                monetary: 100,
                cluster: 0
            },
            {
                customerId: "PRIVATE_C2",
                recency: 20,
                frequency: 2,
                monetary: 200,
                cluster: 0
            },
            {
                customerId: "PRIVATE_C3",
                recency: 1,
                frequency: 4,
                monetary: 1000,
                cluster: 1
            }
        ],
        clusterSizes: [2, 1],
        profiles: [
            {
                cluster: 0,
                customerCount: 2,
                percentage: 66.66666666666667,
                averageRecency: 15,
                averageFrequency: 1.5,
                averageMonetary: 150,
                totalMonetary: 300,
                label: "Lower-spending customers",
                description: "Lower historical spending",
                relativeRfm: {
                    recency: "high",
                    frequency: "low",
                    monetary: "low"
                }
            },
            {
                cluster: 1,
                customerCount: 1,
                percentage: 33.33333333333333,
                averageRecency: 1,
                averageFrequency: 4,
                averageMonetary: 1000,
                totalMonetary: 1000,
                label: "Higher-spending customers",
                description: "Higher historical spending",
                relativeRfm: {
                    recency: "low",
                    frequency: "high",
                    monetary: "high"
                }
            }
        ],
        settings: {
            mode: "manual",
            k: 2,
            seed: 42,
            maxIterations: 100,
            tolerance: 0.000001
        },
        featureNames: ["recency", "frequency", "monetary"],
        featureStatistics: {
            recency: { mean: 10.333333333333334, std: 7.76 },
            frequency: { mean: 2.3333333333333335, std: 1.247 },
            monetary: { mean: 433.3333333333333, std: 402.77 }
        },
        centroids: [
            [0.5, -0.5, -0.5],
            [-1, 1, 1]
        ],
        metrics: {
            inertia: 1.5,
            silhouetteScore: 0.6,
            iterations: 3,
            converged: true
        },
        evaluation: null,
        dataQuality: {
            totalRows: 3,
            eligibleRows: 3,
            excludedRows: 0,
            customerCount: 3,
            referenceDate: "2026-02-10",
            exclusions: {
                invalidDate: 0,
                invalidAmount: 0,
                nonPositiveAmount: 0,
                missingCustomerId: 0,
                missingOrderId: 0
            }
        }
    },
    metrics: {
        preparationMs: 1,
        segmentationMs: 2,
        totalMs: 3
    },
    dataQuality: {
        issues: [{ value: "PRIVATE_SOURCE_DATA" }]
    }
};

// Mock Sequelize operations without connecting to PostgreSQL.
function mockDatabase(existing = null) {
    const calls = {
        created: null,
        profiles: null,
        customers: null,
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
        Segmentation: {
            findOne: async () => existing,
            destroy: async () => {
                calls.destroyed.push("segmentation");
            },
            create: async (values) => {
                calls.created = values;
                return { id: segmentationId, ...values };
            }
        },
        SegmentProfile: {
            destroy: async () => {
                calls.destroyed.push("profiles");
            },
            bulkCreate: async (values) => {
                calls.profiles = values;
            }
        },
        SegmentCustomer: {
            destroy: async () => {
                calls.destroyed.push("customers");
            },
            bulkCreate: async (values) => {
                calls.customers = values;
            }
        }
    };

    return { db, calls };
}

test("saves segmentation and individual RFM points", async () => {
    const { db, calls } = mockDatabase();

    const saved = await saveSegmentationResult({ analysisId, result }, db);

    assert.deepEqual(saved, {
        analysisId,
        segmentationId,
        saved: true
    });

    assert.equal(calls.transactions, 1);
    assert.equal(calls.created.cluster_count, 2);
    assert.equal(calls.created.customers_analyzed, 3);
    assert.equal(calls.profiles.length, 2);
    assert.equal(calls.customers.length, 3);
});

test("replaces original customer IDs with pseudonyms", async () => {
    const { db, calls } = mockDatabase();

    await saveSegmentationResult({ analysisId, result }, db);

    assert.deepEqual(
        calls.customers.map((item) => item.customer_ref),
        ["Customer 1", "Customer 2", "Customer 3"]
    );

    const serialized = JSON.stringify(calls);

    assert.equal(serialized.includes("PRIVATE_C1"), false);
    assert.equal(serialized.includes("PRIVATE_C2"), false);
    assert.equal(serialized.includes("PRIVATE_SOURCE_DATA"), false);
});

test("replaces a previous segmentation", async () => {
    const { db, calls } = mockDatabase({
        id: randomUUID()
    });

    await saveSegmentationResult({ analysisId, result }, db);

    assert.deepEqual(calls.destroyed, [
        "customers",
        "profiles",
        "segmentation"
    ]);
});

test("rejects inconsistent cluster sizes", async () => {
    const { db } = mockDatabase();
    const invalid = structuredClone(result);

    invalid.segmentation.clusterSizes = [1, 2];

    await assert.rejects(
        saveSegmentationResult({ analysisId, result: invalid }, db),
        (error) => error.statusCode === 422
    );
});

test("rejects an invalid customer cluster", async () => {
    const { db } = mockDatabase();
    const invalid = structuredClone(result);

    invalid.segmentation.customers[0].cluster = 5;

    await assert.rejects(
        saveSegmentationResult({ analysisId, result: invalid }, db),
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

    const saved = await saveSegmentationResult(
        { analysisId, result },
        db,
        externalTransaction
    );

    assert.deepEqual(saved, {
        analysisId,
        segmentationId,
        saved: true
    });

    assert.equal(calls.transactions, 0);
    assert.equal(calls.profiles.length, 2);
    assert.equal(calls.customers.length, 3);
});
