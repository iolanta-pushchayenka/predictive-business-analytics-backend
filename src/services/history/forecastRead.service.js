// Convert PostgreSQL DECIMAL to a JavaScript number.
function toNumber(value) {
    return value == null ? null : Number(value);
}

// Restore the saved Forecast result without running ML calculations.
// The analysis ownership must be checked before calling this function.
export async function readSavedForecast(analysisId, db) {
    const { Forecast, ForecastPoint } = db;

    // Find the saved forecast for this analysis.
    const savedForecast = await Forecast.findOne({
        where: { analysis_id: analysisId }
    });

    // An analysis may contain EDA or Segmentation without Forecast.
    if (!savedForecast) {
        return null;
    }

    // Load prediction points in chronological order.
    const points = await ForecastPoint.findAll({
        where: { forecast_id: savedForecast.id },
        order: [["forecast_date", "ASC"]]
    });

    const details = savedForecast.forecast_details;

    // Restore regression predictions.
    const regression = points.map((point) => ({
        date: point.forecast_date,
        predictedRevenue: toNumber(point.predicted_revenue)
    }));

    // Restore naive baseline predictions.
    const naive = points.map((point) => ({
        date: point.forecast_date,
        predictedRevenue: toNumber(point.baseline_revenue)
    }));

    // Put the separately stored test MAEs back into the API structure.
    const evaluation = {
        validation: details.evaluation.validation,
        test: {
            ...details.evaluation.test,

            regression: {
                ...details.evaluation.test.regression,
                metrics: {
                    ...details.evaluation.test.regression.metrics,
                    mae: toNumber(savedForecast.model_mae)
                }
            },

            naive: {
                ...details.evaluation.test.naive,
                metrics: {
                    ...details.evaluation.test.naive.metrics,
                    mae: toNumber(savedForecast.baseline_mae)
                }
            }
        }
    };

    // Reconstruct the original Forecast API response.
    return {
        forecast: {
            dataQuality: details.dataQuality,

            split: {
                trainDays: savedForecast.train_count,
                validationDays: savedForecast.validation_count,
                testDays: savedForecast.test_count
            },

            evaluation,

            finalForecast: {
                horizon: savedForecast.horizon,
                model: details.model,
                regression,
                naive,
                explainability: details.explainability
            }
        },

        metrics: details.metrics
    };
}
