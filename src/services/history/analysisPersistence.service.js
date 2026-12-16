import { getOrCreateAnalysisSession } from "./analysisSession.service.js";
import { saveEdaResult } from "./edaPersistence.service.js";
import { saveForecastResult } from "./forecastPersistence.service.js";
import { saveSegmentationResult } from "./segmentationPersistence.service.js";

const SAVE_OPERATIONS = {
    eda: saveEdaResult,
    forecast: saveForecastResult,
    segmentation: saveSegmentationResult
};

// Create an error for an unsupported operation.
function invalidOperation(message) {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
}

// Save a calculated result and its analysis session atomically.
// The user ID must come from the verified JWT, not the request body.
export async function persistAnalysisResult(
    {
        kind,
        userId,
        sessionKey,
        input,
        result,
        dateRange,
        filename = null,
        name
    },
    db
) {
    const saveResult = SAVE_OPERATIONS[kind];

    if (!saveResult) {
        throw invalidOperation("Unsupported analysis operation");
    }

    if (!input || !result) {
        throw invalidOperation("Missing analysis input or result");
    }

    const sessionInput = {
        userId,
        sessionKey,
        rows: input.rows,
        columns: input.columns,
        mapping: input.mapping,
        formats: input.formats,
        dateRange,
        filename,
        name
    };

    // Retry a concurrent session creation in a fresh transaction.
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            return await db.sequelize.transaction(async (transaction) => {
                // Find an existing session or create a new one.
                const session = await getOrCreateAnalysisSession(
                    sessionInput,
                    db,
                    transaction
                );

                // Save EDA, Forecast or Segmentation in the same transaction.
                await saveResult(
                    {
                        analysisId: session.analysisId,
                        result
                    },
                    db,
                    transaction
                );

                return {
                    analysisId: session.analysisId,
                    created: session.created
                };
            });
        } catch (error) {
            // A concurrent request may have created the session first.
            if (
                error.name !== "SequelizeUniqueConstraintError" ||
                attempt === 1
            ) {
                throw error;
            }
        }
    }
}
