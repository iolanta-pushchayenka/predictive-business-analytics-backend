import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";
import { calculateEdaAnalysis } from "../../src/controllers/eda.controller.js";
import { DatasetProfile } from "../../models/index.js";

// Exercise the complete EDA path with only the database replaced.
vi.mock("../../models/index.js", () => {
    let analysis;
    let profile;
    const points = { destroy: vi.fn(), bulkCreate: vi.fn() };
    return {
        sequelize: {
            transaction: (callback) => callback({ LOCK: { UPDATE: "UPDATE" } })
        },
        Analysis: {
            findOne: () => analysis,
            create: (values) => (analysis = { ...values, id: randomUUID() })
        },
        DatasetProfile: {
            findOne: () => profile,
            create: vi.fn((values) => (profile = values))
        },
        KpiResult: { destroy: vi.fn(), create: vi.fn() },
        SalesTrendPoint: points,
        CategorySalesPoint: points,
        EdaDistributionBin: points
    };
});

test("EDA stores only server-derived dates once and keeps them private on retry", async () => {
    const req = {
        userId: randomUUID(),
        body: {
            sessionKey: randomUUID(),
            dateRange: { minDate: "1900-01-01", maxDate: "2100-01-01" },
            rows: [
                { Date: "2025-03-01", Sales: "100" },
                { Date: "2026-04-30", Sales: "" },
                { Date: "2024-02-29", Sales: "invalid" },
                { Date: "2023-02-29", Sales: "50" }
            ],
            columns: ["Date", "Sales"],
            mapping: { date: "Date", amount: "Sales" },
            formats: { date: DATE_FORMATS.YMD_DASH, amount: AMOUNT_FORMATS.DOT }
        }
    };
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = (error) => {
        throw error;
    };
    await calculateEdaAnalysis(req, res, next);
    await calculateEdaAnalysis(req, res, next);

    expect(DatasetProfile.create).toHaveBeenCalledTimes(1);
    const [profile] = DatasetProfile.create.mock.calls[0];
    expect(profile).toMatchObject({
        min_date: "2024-02-29",
        max_date: "2026-04-30"
    });
    expect(res.json).toHaveBeenCalledTimes(2);
    for (const [body] of res.json.mock.calls) {
        expect(body.analysisId).toBe(profile.analysis_id);
        expect(body).not.toHaveProperty("dateRange");
    }
});
