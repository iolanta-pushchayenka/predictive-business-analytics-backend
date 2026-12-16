import { beforeEach, test, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    runSegmentationAnalysis: vi.fn(),
    runLoggedMlOperation: vi.fn(),
    persistAnalysisResult: vi.fn()
}));

vi.mock("../../src/services/segmentation.service.js", () => ({
    runSegmentationAnalysis: mocks.runSegmentationAnalysis
}));

vi.mock("../../src/utils/mlOperationLogger.js", () => ({
    runLoggedMlOperation: mocks.runLoggedMlOperation
}));

vi.mock("../../src/services/history/analysisPersistence.service.js", () => ({
    persistAnalysisResult: mocks.persistAnalysisResult
}));

vi.mock("../../models/index.js", () => ({
    sequelize: {},
    Analysis: {},
    DatasetProfile: {},
    Segmentation: {},
    SegmentProfile: {},
    SegmentCustomer: {}
}));

import { segmentationAnalysis } from "../../src/controllers/segmentation.controller.js";

const dateRange = { minDate: "2020-01-15", maxDate: "2026-12-31" };
const response = {
    segmentation: {
        settings: { mode: "auto", k: 2 },
        clusterSizes: [2, 3]
    },
    metrics: {
        preparationMs: 1,
        segmentationMs: 2,
        totalMs: 3
    }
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

    mocks.runSegmentationAnalysis.mockReturnValue({ ...response, dateRange });

    // Simulate the existing ML logging wrapper.
    mocks.runLoggedMlOperation.mockImplementation((_kind, _input, operation) =>
        operation()
    );

    mocks.persistAnalysisResult.mockResolvedValue({
        analysisId: "analysis-123",
        created: true
    });
});

test("keeps the existing response without a session key", async () => {
    const req = {
        body: { rows: [] },
        userId: "authenticated-user"
    };

    const res = createResponse();
    const next = vi.fn();

    await segmentationAnalysis(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(response);
    expect(mocks.runLoggedMlOperation).toHaveBeenCalledOnce();
    expect(mocks.persistAnalysisResult).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
});

test("saves segmentation under the authenticated user's session", async () => {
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

    await segmentationAnalysis(req, res, next);

    expect(mocks.persistAnalysisResult).toHaveBeenCalledOnce();

    const savedInput = mocks.persistAnalysisResult.mock.calls[0][0];

    expect(savedInput.kind).toBe("segmentation");
    expect(savedInput.userId).toBe("authenticated-user");
    expect(savedInput.sessionKey).toBe(req.body.sessionKey);
    expect(savedInput.result).toEqual(response);
    expect(savedInput.dateRange).toEqual(dateRange);
    expect(res.body).not.toHaveProperty("dateRange");

    expect(res.body.analysisId).toBe("analysis-123");
    expect(res.body.segmentation).toEqual(response.segmentation);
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

    await segmentationAnalysis(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
});

test("does not save segmentation when computation fails", async () => {
    const error = new Error("At least two customers are required");

    mocks.runSegmentationAnalysis.mockImplementation(() => {
        throw error;
    });

    const req = {
        body: {
            sessionKey: "11111111-1111-4111-8111-111111111111"
        },
        userId: "authenticated-user"
    };

    const res = createResponse();
    const next = vi.fn();

    await segmentationAnalysis(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(mocks.persistAnalysisResult).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
});
