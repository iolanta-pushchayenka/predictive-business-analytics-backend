import { beforeEach, test, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    getSession: vi.fn(),
    saveEda: vi.fn(),
    saveForecast: vi.fn(),
    saveSegmentation: vi.fn()
}));

vi.mock("../../src/services/history/analysisSession.service.js", () => ({
    getOrCreateAnalysisSession: mocks.getSession
}));

vi.mock("../../src/services/history/edaPersistence.service.js", () => ({
    saveEdaResult: mocks.saveEda
}));

vi.mock("../../src/services/history/forecastPersistence.service.js", () => ({
    saveForecastResult: mocks.saveForecast
}));

vi.mock(
    "../../src/services/history/segmentationPersistence.service.js",
    () => ({
        saveSegmentationResult: mocks.saveSegmentation
    })
);

import { persistAnalysisResult } from "../../src/services/history/analysisPersistence.service.js";

const transaction = { id: "shared-transaction" };

const request = {
    kind: "eda",
    dateRange: { minDate: "2026-01-01", maxDate: "2026-01-01" },
    userId: "11111111-1111-4111-8111-111111111111",
    sessionKey: "22222222-2222-4222-8222-222222222222",
    input: {
        rows: [{ Date: "2026-01-01", Sales: "100" }],
        columns: ["Date", "Sales"],
        mapping: { date: "Date", amount: "Sales" },
        formats: {}
    },
    result: { eda: { totalRevenue: "100" } },
    filename: "sales.csv"
};

// Simulate transaction commit or rollback without PostgreSQL.
function mockDatabase() {
    const state = {
        commits: 0,
        rollbacks: 0
    };

    const db = {
        sequelize: {
            transaction: async (callback) => {
                try {
                    const value = await callback(transaction);
                    state.commits += 1;
                    return value;
                } catch (error) {
                    state.rollbacks += 1;
                    throw error;
                }
            }
        }
    };

    return { db, state };
}

beforeEach(() => {
    vi.clearAllMocks();

    mocks.getSession.mockResolvedValue({
        analysisId: "analysis-1",
        created: true
    });

    mocks.saveEda.mockResolvedValue({ saved: true });
    mocks.saveForecast.mockResolvedValue({ saved: true });
    mocks.saveSegmentation.mockResolvedValue({ saved: true });
});

test("uses one transaction for session and EDA persistence", async () => {
    const { db, state } = mockDatabase();

    const saved = await persistAnalysisResult(request, db);

    expect(saved).toEqual({
        analysisId: "analysis-1",
        created: true
    });

    expect(state.commits).toBe(1);
    expect(state.rollbacks).toBe(0);

    expect(mocks.getSession.mock.calls[0][0].dateRange).toEqual(
        request.dateRange
    );
    expect(mocks.getSession.mock.calls[0][2]).toBe(transaction);
    expect(mocks.saveEda.mock.calls[0][2]).toBe(transaction);

    expect(mocks.getSession.mock.calls[0][0].userId).toBe(request.userId);
});

test("rolls back when saving the result fails", async () => {
    const { db, state } = mockDatabase();

    mocks.saveEda.mockRejectedValue(new Error("Database write failed"));

    await expect(persistAnalysisResult(request, db)).rejects.toThrow(
        "Database write failed"
    );

    expect(state.commits).toBe(0);
    expect(state.rollbacks).toBe(1);
});

test("selects the correct persistence service", async () => {
    const { db } = mockDatabase();

    await persistAnalysisResult({ ...request, kind: "forecast" }, db);

    await persistAnalysisResult({ ...request, kind: "segmentation" }, db);

    expect(mocks.saveForecast).toHaveBeenCalledTimes(1);
    expect(mocks.saveSegmentation).toHaveBeenCalledTimes(1);
    expect(mocks.saveEda).not.toHaveBeenCalled();
});

test("retries a UNIQUE conflict using a new transaction", async () => {
    const { db, state } = mockDatabase();

    const error = new Error("Duplicate session");
    error.name = "SequelizeUniqueConstraintError";

    mocks.getSession.mockRejectedValueOnce(error).mockResolvedValueOnce({
        analysisId: "analysis-existing",
        created: false
    });

    const saved = await persistAnalysisResult(request, db);

    expect(saved).toEqual({
        analysisId: "analysis-existing",
        created: false
    });

    expect(state.rollbacks).toBe(1);
    expect(state.commits).toBe(1);
    expect(mocks.getSession).toHaveBeenCalledTimes(2);
    expect(mocks.saveEda).toHaveBeenCalledTimes(1);
});

test("rejects unsupported operations before opening a transaction", async () => {
    const { db, state } = mockDatabase();

    await expect(
        persistAnalysisResult({ ...request, kind: "unknown" }, db)
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(state.commits).toBe(0);
    expect(state.rollbacks).toBe(0);
});
