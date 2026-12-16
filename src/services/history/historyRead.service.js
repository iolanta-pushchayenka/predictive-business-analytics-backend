import { readSavedEda } from "./edaRead.service.js";
import { readSavedForecast } from "./forecastRead.service.js";
import { readSavedSegmentation } from "./segmentationRead.service.js";

// Get the saved analysis list for the authenticated user.
export async function listAnalysisHistory(userId, db) {
    if (!userId) {
        const error = new Error("User ID is required");
        error.statusCode = 401;
        throw error;
    }

    const { Analysis, DatasetProfile, KpiResult, Forecast, Segmentation } = db;

    // Load only metadata and IDs, without large JSONB results.
    const analyses = await Analysis.findAll({
        where: {
            user_id: userId
        },
        attributes: [
            "id",
            "name",
            "result_version",
            "created_at",
            "updated_at"
        ],
        include: [
            {
                model: DatasetProfile,
                attributes: [
                    "filename",
                    "total_rows",
                    "total_columns",
                    "min_date",
                    "max_date"
                ],
                required: false
            },
            {
                model: KpiResult,
                attributes: ["id"],
                required: false
            },
            {
                model: Forecast,
                attributes: ["id"],
                required: false
            },
            {
                model: Segmentation,
                attributes: ["id"],
                required: false
            }
        ],
        order: [
            ["created_at", "DESC"],
            ["id", "DESC"]
        ]
    });

    // Convert Sequelize records into a lightweight History API response.
    return {
        analyses: analyses.map((analysis) => {
            const profile = analysis.DatasetProfile;

            return {
                id: analysis.id,
                name: analysis.name,
                filename: profile?.filename ?? null,
                createdAt: analysis.created_at,
                updatedAt: analysis.updated_at,
                resultVersion: analysis.result_version,

                dataset: {
                    totalRows: profile?.total_rows ?? null,
                    totalColumns: profile?.total_columns ?? null,
                    minDate: profile?.min_date ?? null,
                    maxDate: profile?.max_date ?? null
                },

                availableResults: {
                    eda: Boolean(analysis.KpiResult),
                    forecast: Boolean(analysis.Forecast),
                    segmentation: Boolean(analysis.Segmentation)
                }
            };
        })
    };
}

// Find a saved analysis belonging to the authenticated user.
export async function findOwnedAnalysis(userId, analysisId, db) {
    if (!userId || !analysisId) {
        const error = new Error("User ID and analysis ID are required");
        error.statusCode = 400;
        throw error;
    }

    const analysis = await db.Analysis.findOne({
        where: {
            id: analysisId,
            user_id: userId
        },
        attributes: [
            "id",
            "name",
            "result_version",
            "created_at",
            "updated_at"
        ],
        include: [
            {
                model: db.DatasetProfile,
                attributes: [
                    "filename",
                    "total_rows",
                    "total_columns",
                    "min_date",
                    "max_date"
                ],
                required: false
            }
        ]
    });

    if (!analysis) {
        const error = new Error("Analysis not found");
        error.statusCode = 404;
        throw error;
    }

    return analysis;
}

// Restore all available results for an analysis owned by the user.
export async function getAnalysisHistoryDetails(userId, analysisId, db) {
    // Verify ownership before accessing any analytical results.
    const analysis = await findOwnedAnalysis(userId, analysisId, db);

    // Read stored results without recalculating the source dataset.
    const [eda, forecast, segmentation] = await Promise.all([
        readSavedEda(analysisId, db),
        readSavedForecast(analysisId, db),
        readSavedSegmentation(analysisId, db)
    ]);

    return {
        analysis: {
            id: analysis.id,
            name: analysis.name,
            filename: analysis.DatasetProfile?.filename ?? null,
            createdAt: analysis.created_at,
            updatedAt: analysis.updated_at,
            resultVersion: analysis.result_version,
            dataset: {
                totalRows: analysis.DatasetProfile?.total_rows ?? null,
                totalColumns: analysis.DatasetProfile?.total_columns ?? null,
                minDate: analysis.DatasetProfile?.min_date ?? null,
                maxDate: analysis.DatasetProfile?.max_date ?? null
            }
        },
        results: {
            eda,
            forecast,
            segmentation
        }
    };
}
