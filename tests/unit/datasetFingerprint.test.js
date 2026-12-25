import { test } from "vitest";
import assert from "node:assert/strict";
import { calculateDatasetFingerprint } from "../../src/services/history/datasetFingerprint.js";

const input = {
    rows: [
        { Date: "2026-01-01", Sales: "100" },
        { Date: "2026-01-02", Sales: "200" }
    ],
    columns: ["Date", "Sales"],
    mapping: {
        date: "Date",
        amount: "Sales"
    },
    formats: {
        dateFormat: "YMD_DASH",
        amountFormat: "dot"
    }
};

test("returns a 32-byte SHA-256 Buffer", () => {
    const digest = calculateDatasetFingerprint(input);

    assert.ok(Buffer.isBuffer(digest));
    assert.equal(digest.length, 32);
});

test("produces the same fingerprint for identical input", () => {
    const first = calculateDatasetFingerprint(input);
    const second = calculateDatasetFingerprint(input);

    assert.deepEqual(first, second);
});

test("ignores object property order", () => {
    const reordered = {
        ...input,
        mapping: {
            amount: "Sales",
            date: "Date"
        }
    };

    assert.deepEqual(
        calculateDatasetFingerprint(input),
        calculateDatasetFingerprint(reordered)
    );
});

test("detects changed dataset values", () => {
    const modified = {
        ...input,
        rows: [input.rows[0], { Date: "2026-01-02", Sales: "300" }]
    };

    assert.notDeepEqual(
        calculateDatasetFingerprint(input),
        calculateDatasetFingerprint(modified)
    );
});

test("detects changed preparation settings", () => {
    const modified = {
        ...input,
        formats: {
            ...input.formats,
            amountFormat: "comma"
        }
    };

    assert.notDeepEqual(
        calculateDatasetFingerprint(input),
        calculateDatasetFingerprint(modified)
    );
});
