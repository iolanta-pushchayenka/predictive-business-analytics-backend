import { beforeEach, test, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    runEda: vi.fn(),
    persistAnalysisResult: vi.fn()
}));

vi.mock("../../src/services/eda.service.js", () => ({
    runEda: mocks.runEda
}));

vi.mock("../../src/services/history/analysisPersistence.service.js", () => ({
    persistAnalysisResult: mocks.persistAnalysisResult
}));

vi.mock("../../models/index.js", () => ({
    sequelize: {},
    Analysis: {},
    DatasetProfile: {},
    KpiResult: {},
    SalesTrendPoint: {},
    CategorySalesPoint: {},
    EdaDistributionBin: {}
}));

import { calculateEdaAnalysis } from "../../src/controllers/eda.controller.js";

const dateRange = { minDate: "2020-01-15", maxDate: "2026-12-31" };
const response = {
    eda: { totalRevenue: "100" },
    dataQuality: { report: {} },
    metrics: { preparationMs: 1, edaMs: 2, totalMs: 3 }
};

// Create a minimal Express response mock.
function createResponse() {
    return {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json: vi.fn(function (body) {
            this.body = body;
            return this;
        })
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.runEda.mockReturnValue({ ...response, dateRange });
    mocks.persistAnalysisResult.mockResolvedValue({
        analysisId: "analysis-123",
        created: true
    });
});

test("keeps the existing EDA response without a session key", async () => {
    const req = { body: { rows: [] }, userId: "user-1" };
    const res = createResponse();
    const next = vi.fn();

    await calculateEdaAnalysis(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(response);
    expect(mocks.persistAnalysisResult).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
});

test("persists EDA when a session key is provided", async () => {
    const req = {
        body: {
            rows: [],
            sessionKey: "11111111-1111-4111-8111-111111111111",
            filename: "sales.csv"
        },
        userId: "authenticated-user"
    };

    const res = createResponse();
    const next = vi.fn();

    await calculateEdaAnalysis(req, res, next);

    expect(mocks.persistAnalysisResult).toHaveBeenCalledOnce();

    const input = mocks.persistAnalysisResult.mock.calls[0][0];

    expect(input.kind).toBe("eda");
    expect(input.userId).toBe("authenticated-user");
    expect(input.sessionKey).toBe(req.body.sessionKey);
    expect(input.result).toEqual(response);
    expect(input.dateRange).toEqual(dateRange);
    expect(res.body).not.toHaveProperty("dateRange");

    expect(res.body.analysisId).toBe("analysis-123");
    expect(res.body.eda).toEqual(response.eda);
    expect(next).not.toHaveBeenCalled();
});

test("passes persistence errors to Express error handling", async () => {
    const error = new Error("Database unavailable");

    mocks.persistAnalysisResult.mockRejectedValue(error);

    const req = {
        body: {
            sessionKey: "11111111-1111-4111-8111-111111111111"
        },
        userId: "authenticated-user"
    };

    const res = createResponse();
    const next = vi.fn();

    await calculateEdaAnalysis(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
});
