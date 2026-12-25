import { performance } from "node:perf_hooks";
import { runForecast, selectAnalysisRows } from "analytics-core";
import { getDatasetDateRange } from "./history/datasetDateRange.js";
import { prepareDataset } from "./analysis.service.js";

// Allow roughly three years of daily history while bounding synchronous
// calendar expansion and repeated regression fits on sparse uploads.
const MAX_CALENDAR_DAYS = 1827;
const MS_PER_DAY = 86_400_000;

// The installed core exposes plain errors for expected data limitations.
const UNUSABLE_HISTORY_ERRORS = new Set([
    "Time series is too short for a 7-day forecast evaluation",
    "Training data cannot be empty",
    "Insufficient observations for linear regression",
    "Regression features are linearly dependent",
    "No observed values available for evaluation"
]);

// Mark expected data failures for the shared HTTP error handler.
function unusableHistory(message, cause) {
    const error = new Error(message, { cause });
    error.statusCode = 422;
    return error;
}

// Check the inclusive span of eligible dates before core fills calendar gaps.
function checkCalendarSpan(rows) {
    let firstDate = rows[0].date;
    let lastDate = firstDate;

    for (const { date } of rows) {
        if (date < firstDate) firstDate = date;
        if (date > lastDate) lastDate = date;
    }

    const calendarDays =
        (Date.parse(lastDate) - Date.parse(firstDate)) / MS_PER_DAY + 1;

    if (calendarDays > MAX_CALENDAR_DAYS) {
        throw unusableHistory(
            `Forecast history cannot exceed ${MAX_CALENDAR_DAYS} calendar days`
        );
    }
}

// Prepare sales with the shared analysis pipeline and run the core forecast.
export function runForecastAnalysis(input) {
    const totalStart = performance.now();
    const { result, metrics } = prepareDataset(input);
    const selection = selectAnalysisRows(result, "dailySalesTrends");

    if (selection.status !== "available" || selection.rows.length === 0) {
        throw unusableHistory(
            "Dataset has no usable sales history for forecasting"
        );
    }

    checkCalendarSpan(selection.rows);

    const forecastStart = performance.now();
    let forecast;
    try {
        forecast = runForecast(selection.rows);
    } catch (error) {
        if (
            error instanceof Error &&
            UNUSABLE_HISTORY_ERRORS.has(error.message)
        ) {
            throw unusableHistory(error.message, error);
        }
        throw error;
    }
    const forecastMs = performance.now() - forecastStart;

    return {
        forecast,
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
            forecastMs,
            totalMs: performance.now() - totalStart
        }
    };
}
