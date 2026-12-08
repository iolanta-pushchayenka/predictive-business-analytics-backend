import { performance } from "node:perf_hooks";
import { logInfo, logError } from "./logger.js";

// Convert measured time to a compact, finite number.
function safeDuration(value) {
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

// Map an application error to a safe HTTP status code.
function getErrorStatus(error) {
    const status = error?.statusCode ?? error?.status;

    return Number.isInteger(status) && status >= 400 && status < 600
        ? status
        : 500;
}

// Execute a synchronous ML operation and write structured lifecycle logs.
export function runLoggedMlOperation(operation, input, execute) {
    const start = performance.now();

    // Record only the number of input rows, not their contents.
    const inputRows = Array.isArray(input?.rows) ? input.rows.length : null;

    logInfo("ml_operation_started", {
        operation,
        mode: "server",
        inputRows,
        status: "started"
    });

    try {
        const response = execute();

        // Use the timing metrics already measured by the ML service.
        const computationMs =
            operation === "forecast"
                ? response.metrics?.forecastMs
                : response.metrics?.segmentationMs;

        const details = {
            operation,
            mode: "server",
            status: "success",
            inputRows,
            preparationMs: safeDuration(response.metrics?.preparationMs),
            computationMs: safeDuration(computationMs),
            totalMs: safeDuration(response.metrics?.totalMs),
            durationMs: safeDuration(performance.now() - start)
        };

        // Include only aggregate K-means results.
        if (operation === "segmentation") {
            details.selectedK = response.segmentation?.settings?.k;
            details.silhouetteScore =
                response.segmentation?.metrics?.silhouetteScore;
        }

        logInfo("ml_operation_completed", details);

        return response;
    } catch (error) {
        const statusCode = getErrorStatus(error);

        logError("ml_operation_failed", {
            operation,
            mode: "server",
            status: "failed",
            inputRows,
            statusCode,
            errorCategory:
                statusCode === 422
                    ? "unusable_data"
                    : statusCode < 500
                      ? "client_error"
                      : "internal_error",
            durationMs: safeDuration(performance.now() - start)
        });

        // Preserve the original error for the existing Express handler.
        throw error;
    }
}
