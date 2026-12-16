import { beforeEach, test, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    runForecastAnalysis: vi.fn(),
    runLoggedMlOperation: vi.fn(),
    persistAnalysisResult: vi.fn()
}));

vi.mock("../../src/services/forecast.service.js", () => ({
    runForecastAnalysis: mocks.runForecastAnalysis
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
    Forecast: {},
    ForecastPoint: {}
}));

import { forecastAnalysis } from "../../src/controllers/forecast.controller.js";

const dateRange = { minDate: "2020-01-15", maxDate: "2026-12-31" };
const response = {
    forecast: {
        finalForecast: {
            horizon: 7
        }
    },
    metrics: {
        preparationMs: 1,
        forecastMs: 2,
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

    mocks.runForecastAnalysis.mockReturnValue({ ...response, dateRange });

    // Simulate the existing logging wrapper.
    mocks.runLoggedMlOperation.mockImplementation((_kind, _input, operation) =>
        operation()
    );

    mocks.persistAnalysisResult.mockResolvedValue({
        analysisId: "analysis-123",
        created: true
    });
});

test("keeps the existing forecast response without a session key", async () => {
    const req = {
        body: { rows: [] },
        userId: "authenticated-user"
    };

    const res = createResponse();
    const next = vi.fn();

    await forecastAnalysis(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(response);

    expect(mocks.runLoggedMlOperation).toHaveBeenCalledOnce();
    expect(mocks.persistAnalysisResult).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
});

test("saves a forecast using the authenticated user ID", async () => {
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

    await forecastAnalysis(req, res, next);

    expect(mocks.persistAnalysisResult).toHaveBeenCalledOnce();

    const savedInput = mocks.persistAnalysisResult.mock.calls[0][0];

    expect(savedInput.kind).toBe("forecast");
    expect(savedInput.userId).toBe("authenticated-user");
    expect(savedInput.sessionKey).toBe(req.body.sessionKey);
    expect(savedInput.result).toEqual(response);
    expect(savedInput.dateRange).toEqual(dateRange);
    expect(res.body).not.toHaveProperty("dateRange");

    expect(res.body.analysisId).toBe("analysis-123");
    expect(res.body.forecast).toEqual(response.forecast);
    expect(next).not.toHaveBeenCalled();
});

test("passes database errors to Express error handling", async () => {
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

    await forecastAnalysis(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
});

test("does not save a forecast when computation fails", async () => {
    const error = new Error("Insufficient observations");

    mocks.runForecastAnalysis.mockImplementation(() => {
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

    await forecastAnalysis(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(mocks.persistAnalysisResult).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
});
