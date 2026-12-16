import { calculateDatasetFingerprint } from "./datasetFingerprint.js";

// Create an HTTP-compatible application error.
function sessionError(message, statusCode) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

// Validate the identifiers and metadata before accessing the database.
function validateInput({ userId, sessionKey, rows, columns }) {
    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(userId) || !uuidPattern.test(sessionKey)) {
        throw sessionError("Invalid user or session identifier", 400);
    }

    if (!Array.isArray(rows) || !Array.isArray(columns)) {
        throw sessionError("Invalid dataset metadata", 400);
    }
}

// Read an existing session and verify its dataset fingerprint.
async function findExistingSession(
    { Analysis, DatasetProfile },
    { userId, sessionKey, fingerprint },
    transaction
) {
    const analysis = await Analysis.findOne({
        where: {
            user_id: userId,
            session_key: sessionKey
        },
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    if (!analysis) return null;

    const profile = await DatasetProfile.findOne({
        where: { analysis_id: analysis.id },
        transaction
    });

    if (!profile || !Buffer.isBuffer(profile.dataset_fingerprint)) {
        throw sessionError("Incomplete analysis session metadata", 500);
    }

    if (!profile.dataset_fingerprint.equals(fingerprint)) {
        throw sessionError(
            "This analysis session belongs to a different dataset",
            409
        );
    }

    return analysis;
}

// Create or reuse an analysis session in a single transaction.
// Database dependencies are passed explicitly for isolated unit testing.
// Create or reuse an analysis session.
// Support an external transaction for atomic result persistence.
export async function getOrCreateAnalysisSession(
    input,
    db,
    externalTransaction = null
) {
    const {
        userId,
        sessionKey,
        rows,
        columns,
        mapping,
        formats,
        filename = null
    } = input;

    validateInput(input);

    const fingerprint = calculateDatasetFingerprint({
        rows,
        columns,
        mapping,
        formats
    });

    const { sequelize, Analysis, DatasetProfile } = db;

    const context = { userId, sessionKey, fingerprint };
    const name = input.name || filename || "Untitled analysis";

    if (name.length > 255 || (filename !== null && filename.length > 255)) {
        throw sessionError("Analysis name or filename is too long", 400);
    }

    // Find or create the session within the supplied transaction.
    async function createOrFind(transaction) {
        const existing = await findExistingSession(db, context, transaction);

        if (existing) {
            return {
                analysisId: existing.id,
                created: false
            };
        }

        const analysis = await Analysis.create(
            {
                user_id: userId,
                session_key: sessionKey,
                result_version: 1,
                name
            },
            { transaction }
        );

        await DatasetProfile.create(
            {
                analysis_id: analysis.id,
                filename,
                dataset_fingerprint: fingerprint,
                total_rows: rows.length,
                total_columns: columns.length,
                min_date: input.dateRange?.minDate ?? null,
                max_date: input.dateRange?.maxDate ?? null
            },
            { transaction }
        );

        return {
            analysisId: analysis.id,
            created: true
        };
    }

    // The calling service controls COMMIT and ROLLBACK.
    if (externalTransaction) {
        return createOrFind(externalTransaction);
    }

    // Standalone calls retain their own transaction.
    try {
        return await sequelize.transaction(createOrFind);
    } catch (error) {
        if (error.name !== "SequelizeUniqueConstraintError") {
            throw error;
        }

        // Retry the lookup in a new transaction after a UNIQUE conflict.
        return sequelize.transaction(async (transaction) => {
            const existing = await findExistingSession(
                db,
                context,
                transaction
            );

            if (!existing) {
                throw sessionError("Analysis session conflict", 409);
            }

            return {
                analysisId: existing.id,
                created: false
            };
        });
    }
}
