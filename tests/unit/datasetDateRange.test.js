import { expect, test } from "vitest";
import { getDatasetDateRange } from "../../src/services/history/datasetDateRange.js";

const valid = (date) => ({ dateStatus: "valid", date });

test("finds bounds across years regardless of row order or sales eligibility", () => {
    const rows = [
        valid("2023-06-10"),
        {
            ...valid("2020-01-15"),
            amountStatus: "invalid",
            validForSales: false
        },
        {
            ...valid("2026-12-31"),
            amountStatus: "missing",
            validForSales: false
        },
        { dateStatus: "invalid", date: "2019-02-31" },
        { dateStatus: "missing", date: null }
    ];
    expect(getDatasetDateRange(rows)).toEqual({
        minDate: "2020-01-15",
        maxDate: "2026-12-31"
    });
});

test.each([1, 3])(
    "keeps equal bounds for %i occurrence(s) of one date",
    (count) => {
        const date = "2026-05-01";
        expect(getDatasetDateRange(Array(count).fill(valid(date)))).toEqual({
            minDate: date,
            maxDate: date
        });
    }
);

test("returns two nulls for empty input or no usable dates", () => {
    const empty = { minDate: null, maxDate: null };
    expect(getDatasetDateRange([])).toEqual(empty);
    expect(
        getDatasetDateRange([
            { dateStatus: "missing", date: null },
            { dateStatus: "invalid", date: null },
            valid(null),
            valid("")
        ])
    ).toEqual(empty);
});
