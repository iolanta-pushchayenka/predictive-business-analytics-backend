import { test } from "vitest";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { getOrCreateAnalysisSession } from "../../src/services/history/analysisSession.service.js";
import { calculateDatasetFingerprint } from "../../src/services/history/datasetFingerprint.js";

const userId = randomUUID();
const sessionKey = randomUUID();

const input = {
    userId,
    sessionKey,
    rows: [{ Date: "2026-01-01", Sales: "100" }],
    columns: ["Date", "Sales"],
    mapping: { date: "Date", amount: "Sales" },
    formats: { dateFormat: "YMD_DASH", amountFormat: "dot" },
    filename: "sales.csv"
};

// Build an in-memory imitation of the Sequelize operations used by the service.
function mockDatabase(existing = null) {
    const calls = {
        analyses: [],
        profiles: []
    };

    let analysis = existing;

    const transaction = {
        LOCK: { UPDATE: "UPDATE" }
    };

    const db = {
        sequelize: {
            transaction: async (callback) => callback(transaction)
        },
        Analysis: {
            findOne: async () => analysis,
            create: async (values) => {
                calls.analyses.push(values);
                analysis = { id: randomUUID(), ...values };
                return analysis;
            }
        },
        DatasetProfile: {
            findOne: async () => analysis?.profile ?? null,
            create: async (values) => {
                calls.profiles.push(values);
                analysis.profile = values;
                return values;
            }
        }
    };

    return { db, calls };
}

test("creates a session and dataset profile", async () => {
    const { db, calls } = mockDatabase();

    const result = await getOrCreateAnalysisSession(input, db);

    assert.equal(result.created, true);
    assert.ok(result.analysisId);
    assert.equal(calls.analyses.length, 1);
    assert.equal(calls.profiles.length, 1);
    assert.equal(calls.profiles[0].min_date, null);
    assert.equal(calls.profiles[0].max_date, null);
    assert.equal(calls.profiles[0].total_rows, 1);
    assert.equal(calls.profiles[0].filename, "sales.csv");
    assert.equal(calls.profiles[0].dataset_fingerprint.length, 32);
});

test("reuses a session with the same fingerprint", async () => {
    const fingerprint = calculateDatasetFingerprint(input);

    const existing = {
        id: randomUUID(),
        user_id: userId,
        session_key: sessionKey,
        profile: { dataset_fingerprint: fingerprint }
    };

    const { db, calls } = mockDatabase(existing);

    const result = await getOrCreateAnalysisSession(input, db);

    assert.equal(result.created, false);
    assert.equal(result.analysisId, existing.id);
    assert.equal(calls.analyses.length, 0);
    assert.equal(calls.profiles.length, 0);
});

test("rejects a different dataset in an existing session", async () => {
    const existing = {
        id: randomUUID(),
        profile: {
            dataset_fingerprint: Buffer.alloc(32, 1)
        }
    };

    const { db } = mockDatabase(existing);

    await assert.rejects(
        getOrCreateAnalysisSession(input, db),
        (error) => error.statusCode === 409
    );
});

test("uses external transaction without opening a nested transaction", async () => {
    const { db, calls } = mockDatabase();

    const externalTransaction = {
        LOCK: { UPDATE: "UPDATE" }
    };

    db.sequelize.transaction = async () => {
        throw new Error("Unexpected nested transaction");
    };

    const result = await getOrCreateAnalysisSession(
        {
            ...input,
            dateRange: { minDate: "2020-01-15", maxDate: "2026-12-31" }
        },
        db,
        externalTransaction
    );

    assert.equal(result.created, true);
    assert.ok(result.analysisId);
    assert.equal(calls.analyses.length, 1);
    assert.equal(calls.profiles.length, 1);
    assert.equal(calls.profiles[0].min_date, "2020-01-15");
    assert.equal(calls.profiles[0].max_date, "2026-12-31");
});
