// src/services/history/forecastPersistence.service.js

// Create an HTTP-compatible error for invalid forecast data.
function invalidForecast(message) {
    const error = new Error(message);
    error.statusCode = 422;
    return error;
}

// Validate the final predictions before writing them to PostgreSQL.
function buildForecastPoints(regression, naive, horizon) {
    if (
        !Array.isArray(regression) ||
        !Array.isArray(naive) ||
        regression.length !== horizon ||
        naive.length !== horizon
    ) {
        throw invalidForecast("Invalid forecast horizon or points");
    }

    const dates = new Set();

    return regression.map((point, index) => {
        const baseline = naive[index];

        if (
            !point ||
            !baseline ||
            typeof point.date !== "string" ||
            point.date !== baseline.date ||
            !Number.isFinite(point.predictedRevenue) ||
            !Number.isFinite(baseline.predictedRevenue) ||
            dates.has(point.date)
        ) {
            throw invalidForecast("Invalid forecast point");
        }

        dates.add(point.date);

        return {
            forecast_date: point.date,
            predicted_revenue: String(point.predictedRevenue),
            baseline_revenue: String(baseline.predictedRevenue)
        };
    });
}

// Build the Forecast JSONB without duplicating test MAE values.
function buildForecastDetails(forecast, metrics) {
    const { regression, naive, ...testPeriod } = forecast.evaluation.test;

    // Keep test RMSE and evaluated count; MAE is stored in separate columns.
    const regressionMetrics = {
        rmse: regression.metrics.rmse,
        evaluatedCount: regression.metrics.evaluatedCount
    };

    const naiveMetrics = {
        rmse: naive.metrics.rmse,
        evaluatedCount: naive.metrics.evaluatedCount
    };

    return {
        dataQuality: forecast.dataQuality,

        evaluation: {
            validation: forecast.evaluation.validation,
            test: {
                ...testPeriod,
                regression: {
                    ...regression,
                    metrics: regressionMetrics
                },
                naive: {
                    ...naive,
                    metrics: naiveMetrics
                }
            }
        },

        model: forecast.finalForecast.model,
        explainability: forecast.finalForecast.explainability,

        metrics: {
            preparationMs: metrics.preparationMs,
            forecastMs: metrics.forecastMs,
            totalMs: metrics.totalMs
        }
    };
}
// Atomically save or replace the forecast of an existing analysis.
// The caller must first verify analysis ownership and dataset fingerprint.
// Save Forecast using a shared transaction when provided.
export async function saveForecastResult(
    { analysisId, result },
    db,
    externalTransaction = null
) {
    if (!analysisId || !result?.forecast || !result?.metrics) {
        throw invalidForecast("Missing analysis ID or forecast result");
    }

    const { forecast, metrics } = result;
    const { split, evaluation, finalForecast } = forecast;

    if (
        !split ||
        !evaluation?.test?.regression?.metrics ||
        !evaluation?.test?.naive?.metrics ||
        !finalForecast ||
        !Number.isInteger(finalForecast.horizon) ||
        finalForecast.horizon < 1
    ) {
        throw invalidForecast("Incomplete forecast result");
    }

    const points = buildForecastPoints(
        finalForecast.regression,
        finalForecast.naive,
        finalForecast.horizon
    );

    const details = buildForecastDetails(forecast, metrics);

    const { sequelize, Analysis, Forecast, ForecastPoint } = db;

    // Save forecast records using the selected transaction.
    async function saveInTransaction(transaction) {
        // Lock the analysis to serialize writes for this session.
        const analysis = await Analysis.findOne({
            where: { id: analysisId },
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (!analysis) {
            throw invalidForecast("Analysis session not found");
        }

        // Find an earlier forecast for this analysis, if one exists.
        const existing = await Forecast.findOne({
            where: { analysis_id: analysisId },
            transaction
        });

        // Replace only Forecasting data, leaving EDA and Segmentation intact.
        if (existing) {
            await ForecastPoint.destroy({
                where: { forecast_id: existing.id },
                transaction
            });

            await Forecast.destroy({
                where: { id: existing.id },
                transaction
            });
        }

        // Save model metadata, evaluation metrics and SHAP explanations.
        const savedForecast = await Forecast.create(
            {
                analysis_id: analysisId,
                train_count: split.trainDays,
                validation_count: split.validationDays,
                test_count: split.testDays,
                horizon: finalForecast.horizon,
                model_mae: String(evaluation.test.regression.metrics.mae),
                baseline_mae: String(evaluation.test.naive.metrics.mae),
                forecast_details: details
            },
            { transaction }
        );

        // Save the OLS and naïve predictions for each forecast date.
        await ForecastPoint.bulkCreate(
            points.map((point) => ({
                forecast_id: savedForecast.id,
                ...point
            })),
            {
                transaction,
                validate: true
            }
        );
        return {
            analysisId,
            forecastId: savedForecast.id,
            saved: true
        };
    }

    // Reuse the parent transaction or create a standalone one.
    if (externalTransaction) {
        return saveInTransaction(externalTransaction);
    }

    return sequelize.transaction(saveInTransaction);
}
