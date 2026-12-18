import { performance } from "node:perf_hooks";
import { runSegmentation } from "analytics-core";
import { getDatasetDateRange } from "./history/datasetDateRange.js";
import { prepareDataset } from "./analysis.service.js";

const MAX_SEGMENTATION_CUSTOMERS = 2000;

// Expected data limitations that make segmentation impossible.
const UNUSABLE_SEGMENTATION_ERRORS = new Set([
    "No eligible purchase records for RFM analysis",
    "At least two customers are required",
    "Not enough distinct points for the selected K",
    "Cannot initialize K-means centroids",
    "Cannot repair an empty cluster",
    "No converged K-means solution found",
    "K must be between 2 and the customer count"
]);

// Mark expected data limitations as HTTP 422 errors.
function unusableSegmentation(message, cause) {
    const error = new Error(message, { cause });
    error.statusCode = 422;
    return error;
}

// Count distinct customers with usable purchase records.
function countEligibleCustomers(preparedRows) {
    const customerIds = new Set();

    for (const row of preparedRows) {
        if (
            row.dateStatus === "valid" &&
            row.amountStatus === "valid" &&
            Number(row.amount) > 0 &&
            row.customerId &&
            row.orderId
        ) {
            customerIds.add(row.customerId);
        }
    }

    return customerIds.size;
}

// Prepare business data and run customer segmentation.
export function runSegmentationAnalysis(input) {
    const totalStart = performance.now();

    const { result, metrics } = prepareDataset(input);

    // RFM segmentation requires customer and order identifiers.
    if (!input.mapping.customerId || !input.mapping.orderId) {
        throw unusableSegmentation(
            "Customer ID and Order ID columns are required for segmentation"
        );
    }

    const eligibleCustomers = countEligibleCustomers(result.preparedRows);

    if (eligibleCustomers < 2) {
        throw unusableSegmentation(
            "At least two eligible customers are required for segmentation"
        );
    }

    if (eligibleCustomers > MAX_SEGMENTATION_CUSTOMERS) {
        throw unusableSegmentation(
            `Segmentation cannot exceed ${MAX_SEGMENTATION_CUSTOMERS} eligible customers`
        );
    }

    // Run the shared RFM and K-means pipeline.
    const segmentationStart = performance.now();
    let segmentation;

    try {
        segmentation = runSegmentation(
            result.preparedRows,
            input.mapping,
            input.options ?? {}
        );
    } catch (error) {
        if (
            error instanceof Error &&
            UNUSABLE_SEGMENTATION_ERRORS.has(error.message)
        ) {
            throw unusableSegmentation(error.message, error);
        }

        throw error;
    }

    const segmentationMs = performance.now() - segmentationStart;

    return {
        segmentation,
        ...(input.sessionKey && {
            dateRange: getDatasetDateRange(result.preparedRows)
        }),
        dataQuality: {
            report: result.report,
            issues: result.issues,
            outlierAnalysis: result.outlierAnalysis,
            analysisEligibility: result.analysisEligibility,
            integrity: result.integrity
        },
        metrics: {
            preparationMs: metrics.computationMs,
            segmentationMs,
            totalMs: performance.now() - totalStart
        }
    };
}
