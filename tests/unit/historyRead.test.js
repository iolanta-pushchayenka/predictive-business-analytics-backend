import { beforeEach, describe, expect, it, vi } from "vitest";

import {
    listAnalysisHistory,
    findOwnedAnalysis,
    getAnalysisHistoryDetails
} from "../../src/services/history/historyRead.service.js";

import { readSavedEda } from "../../src/services/history/edaRead.service.js";
import { readSavedForecast } from "../../src/services/history/forecastRead.service.js";
import { readSavedSegmentation } from "../../src/services/history/segmentationRead.service.js";

// Mock dashboard readers to test history access separately.
vi.mock("../../src/services/history/edaRead.service.js", () => ({
    readSavedEda: vi.fn()
}));

vi.mock("../../src/services/history/forecastRead.service.js", () => ({
    readSavedForecast: vi.fn()
}));

vi.mock("../../src/services/history/segmentationRead.service.js", () => ({
    readSavedSegmentation: vi.fn()
}));

const userId = "550e8400-e29b-41d4-a716-446655440000";
const analysisId = "2e65a176-530f-4529-931e-ea3650c147b7";

// Create a saved analysis with its dataset metadata.
function createAnalysis() {
    return {
        id: analysisId,
        name: "Sales Analysis",
        result_version: 1,
        created_at: "2026-12-15T10:00:00.000Z",
        updated_at: "2026-12-15T11:00:00.000Z",

        DatasetProfile: {
            filename: "sales.csv",
            total_rows: 120,
            total_columns: 5,
            min_date: "2025-01-01",
            max_date: "2025-04-30"
        },

        KpiResult: { id: "eda-1" },
        Forecast: { id: "forecast-1" },
        Segmentation: { id: "segmentation-1" }
    };
}

// Create mocked Sequelize models.
function createDb() {
    return {
        Analysis: {
            findAll: vi.fn(),
            findOne: vi.fn()
        },
        DatasetProfile: {},
        KpiResult: {},
        Forecast: {},
        Segmentation: {},
        SalesTrendPoint: {},
        CategorySalesPoint: {},
        EdaDistributionBin: {},
        ForecastPoint: {},
        SegmentProfile: {},
        SegmentCustomer: {}
    };
}

beforeEach(() => {
    vi.resetAllMocks();
});

describe("listAnalysisHistory", () => {
    it("returns saved analyses belonging to the authenticated user", async () => {
        const db = createDb();
        db.Analysis.findAll.mockResolvedValue([createAnalysis()]);

        const result = await listAnalysisHistory(userId, db);

        expect(result.analyses).toHaveLength(1);

        expect(result.analyses[0]).toMatchObject({
            id: analysisId,
            name: "Sales Analysis",
            filename: "sales.csv",
            resultVersion: 1,
            dataset: {
                totalRows: 120,
                totalColumns: 5,
                minDate: "2025-01-01",
                maxDate: "2025-04-30"
            },
            availableResults: {
                eda: true,
                forecast: true,
                segmentation: true
            }
        });

        expect(db.Analysis.findAll).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { user_id: userId }
            })
        );
    });

    it("returns an empty list when no analyses exist", async () => {
        const db = createDb();
        db.Analysis.findAll.mockResolvedValue([]);

        const result = await listAnalysisHistory(userId, db);

        expect(result).toEqual({ analyses: [] });
    });

    it("handles missing metadata and analytical results", async () => {
        const db = createDb();

        db.Analysis.findAll.mockResolvedValue([
            {
                ...createAnalysis(),
                DatasetProfile: null,
                KpiResult: null,
                Forecast: null,
                Segmentation: null
            }
        ]);

        const result = await listAnalysisHistory(userId, db);

        expect(result.analyses[0]).toMatchObject({
            filename: null,
            dataset: {
                totalRows: null,
                totalColumns: null,
                minDate: null,
                maxDate: null
            },
            availableResults: {
                eda: false,
                forecast: false,
                segmentation: false
            }
        });
    });

    it("rejects requests without a user ID", async () => {
        const db = createDb();

        await expect(listAnalysisHistory(null, db)).rejects.toMatchObject({
            statusCode: 401
        });

        expect(db.Analysis.findAll).not.toHaveBeenCalled();
    });
});

describe("findOwnedAnalysis", () => {
    it("finds an analysis belonging to the current user", async () => {
        const db = createDb();
        db.Analysis.findOne.mockResolvedValue(createAnalysis());

        const result = await findOwnedAnalysis(userId, analysisId, db);

        expect(result.id).toBe(analysisId);

        expect(db.Analysis.findOne).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    id: analysisId,
                    user_id: userId
                }
            })
        );
    });

    it("returns 404 when an analysis is not accessible", async () => {
        const db = createDb();
        db.Analysis.findOne.mockResolvedValue(null);

        await expect(
            findOwnedAnalysis(userId, analysisId, db)
        ).rejects.toMatchObject({
            statusCode: 404
        });
    });

    it("rejects missing identifiers", async () => {
        const db = createDb();

        await expect(
            findOwnedAnalysis(null, analysisId, db)
        ).rejects.toMatchObject({
            statusCode: 400
        });

        await expect(findOwnedAnalysis(userId, null, db)).rejects.toMatchObject(
            {
                statusCode: 400
            }
        );

        expect(db.Analysis.findOne).not.toHaveBeenCalled();
    });
});

describe("getAnalysisHistoryDetails", () => {
    it("restores all results after verifying ownership", async () => {
        const db = createDb();
        db.Analysis.findOne.mockResolvedValue(createAnalysis());

        const edaResult = { eda: { totalRevenue: 32310 } };
        const forecastResult = { forecast: { horizon: 7 } };
        const segmentationResult = {
            segmentation: { clusterSizes: [6, 4] }
        };

        vi.mocked(readSavedEda).mockResolvedValue(edaResult);
        vi.mocked(readSavedForecast).mockResolvedValue(forecastResult);
        vi.mocked(readSavedSegmentation).mockResolvedValue(segmentationResult);

        const result = await getAnalysisHistoryDetails(userId, analysisId, db);

        expect(result.analysis).toMatchObject({
            id: analysisId,
            name: "Sales Analysis",
            filename: "sales.csv",
            dataset: {
                minDate: "2025-01-01",
                maxDate: "2025-04-30"
            },
            resultVersion: 1
        });

        expect(result.results).toEqual({
            eda: edaResult,
            forecast: forecastResult,
            segmentation: segmentationResult
        });

        expect(readSavedEda).toHaveBeenCalledWith(analysisId, db);
        expect(readSavedForecast).toHaveBeenCalledWith(analysisId, db);
        expect(readSavedSegmentation).toHaveBeenCalledWith(analysisId, db);
    });

    it("allows an analysis to have only some results", async () => {
        const db = createDb();
        db.Analysis.findOne.mockResolvedValue(createAnalysis());

        vi.mocked(readSavedEda).mockResolvedValue({
            eda: { totalRevenue: 1000 }
        });
        vi.mocked(readSavedForecast).mockResolvedValue(null);
        vi.mocked(readSavedSegmentation).mockResolvedValue(null);

        const result = await getAnalysisHistoryDetails(userId, analysisId, db);

        expect(result.results.eda).not.toBeNull();
        expect(result.results.forecast).toBeNull();
        expect(result.results.segmentation).toBeNull();
    });

    it("does not read dashboard data when ownership check fails", async () => {
        const db = createDb();
        db.Analysis.findOne.mockResolvedValue(null);

        await expect(
            getAnalysisHistoryDetails(userId, analysisId, db)
        ).rejects.toMatchObject({
            statusCode: 404
        });

        expect(readSavedEda).not.toHaveBeenCalled();
        expect(readSavedForecast).not.toHaveBeenCalled();
        expect(readSavedSegmentation).not.toHaveBeenCalled();
    });
});
