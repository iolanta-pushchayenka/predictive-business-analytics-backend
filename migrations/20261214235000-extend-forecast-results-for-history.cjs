"use strict";

// Fixed object keys. The model also validates individual window and SHAP entries.
function object(path, fields) {
    const keys = Object.keys(fields)
        .map((key) => `'${key}'`)
        .join(", ");
    return [
        `jsonb_typeof(${path}) = 'object'`,
        `(${path}) - ARRAY[${keys}] = '{}'::jsonb`,
        ...Object.entries(fields).map(([key, type]) =>
            typeof type === "string"
                ? `jsonb_typeof(${path}->'${key}') = '${type}'`
                : object(`${path}->'${key}'`, type)
        )
    ].join(" AND ");
}

const errors = { rmse: "number", evaluatedCount: "number" };
function period(metrics) {
    return {
        startDate: "string",
        endDate: "string",
        horizon: "number",
        totalDays: "number",
        evaluatedDays: "number",
        coverage: "number",
        windows: "array",
        regression: { metrics },
        naive: { metrics }
    };
}

const shape = object("forecast_details", {
    dataQuality: {
        totalDays: "number",
        observedDays: "number",
        missingDays: "number",
        missingPercentage: "number"
    },
    evaluation: {
        validation: period({ ...errors, mae: "number" }),
        test: period(errors)
    },
    model: {
        method: "string",
        intercept: "number",
        coefficients: "array",
        featureCount: "number"
    },
    explainability: {
        method: "string",
        backgroundSource: "string",
        forecasts: "array",
        featureImportance: {
            method: "string",
            sampleCount: "number",
            backgroundSize: "number",
            features: "array"
        }
    },
    metrics: {
        preparationMs: "number",
        forecastMs: "number",
        totalMs: "number"
    }
});

function execute({ sequelize }, sql) {
    return sequelize.transaction((transaction) =>
        sequelize.query(sql, { transaction })
    );
}

module.exports = {
    up(qi) {
        return execute(
            qi,
            `
            ALTER TABLE forecasts
                DROP CONSTRAINT forecasts_values_check,
                ALTER COLUMN model_mae TYPE NUMERIC,
                ALTER COLUMN baseline_mae TYPE NUMERIC,
                ALTER COLUMN model_mae DROP NOT NULL,
                ALTER COLUMN baseline_mae DROP NOT NULL,
                ADD COLUMN validation_count INTEGER,
                ADD COLUMN horizon INTEGER,
                ADD COLUMN forecast_details JSONB,
                ADD CONSTRAINT forecasts_values_check CHECK (
                    train_count >= 2 AND test_count >= 1 AND validation_count >= 1 AND horizon >= 1
                    AND model_mae >= 0 AND model_mae < 'Infinity'
                    AND baseline_mae >= 0 AND baseline_mae < 'Infinity'
                ),
                ADD CONSTRAINT forecasts_details_check CHECK (
                    forecast_details IS NULL OR (
                        validation_count IS NOT NULL AND horizon IS NOT NULL AND ${shape}
                        AND jsonb_array_length(forecast_details->'explainability'->'forecasts') = horizon
                    ) IS TRUE
                );

            ALTER TABLE forecast_points
                DROP CONSTRAINT forecast_points_revenue_check,
                ALTER COLUMN predicted_revenue TYPE NUMERIC,
                ALTER COLUMN predicted_revenue DROP NOT NULL,
                ADD COLUMN baseline_revenue NUMERIC,
                ADD CONSTRAINT forecast_points_revenue_check CHECK (
                    (predicted_revenue IS NOT NULL OR baseline_revenue IS NOT NULL)
                    AND predicted_revenue > '-Infinity' AND predicted_revenue < 'Infinity'
                    AND baseline_revenue > '-Infinity' AND baseline_revenue < 'Infinity'
                );
        `
        );
    },

    down(qi) {
        return execute(
            qi,
            `
            LOCK TABLE forecasts, forecast_points IN ACCESS EXCLUSIVE MODE;
            DO $$
            BEGIN
                IF EXISTS (SELECT FROM forecasts WHERE forecast_details IS NOT NULL
                    OR horizon IS NOT NULL OR validation_count IS NOT NULL
                    OR model_mae <> round(model_mae, 6) OR baseline_mae <> round(baseline_mae, 6))
                OR EXISTS (SELECT FROM forecast_points WHERE baseline_revenue IS NOT NULL
                    OR predicted_revenue <> round(predicted_revenue, 2))
                THEN RAISE EXCEPTION 'Cannot revert forecast history without data loss';
                END IF;
            END $$;

            ALTER TABLE forecast_points
                DROP CONSTRAINT forecast_points_revenue_check,
                DROP COLUMN baseline_revenue,
                ALTER COLUMN predicted_revenue TYPE NUMERIC(18,2),
                ALTER COLUMN predicted_revenue SET NOT NULL,
                ADD CONSTRAINT forecast_points_revenue_check CHECK (predicted_revenue >= 0);

            ALTER TABLE forecasts
                DROP CONSTRAINT forecasts_details_check,
                DROP CONSTRAINT forecasts_values_check,
                DROP COLUMN forecast_details,
                DROP COLUMN validation_count,
                DROP COLUMN horizon,
                ALTER COLUMN model_mae TYPE NUMERIC(20,6),
                ALTER COLUMN baseline_mae TYPE NUMERIC(20,6),
                ALTER COLUMN model_mae SET NOT NULL,
                ALTER COLUMN baseline_mae SET NOT NULL,
                ADD CONSTRAINT forecasts_values_check CHECK (
                    train_count >= 2 AND test_count >= 1 AND model_mae >= 0 AND baseline_mae >= 0
                );
        `
        );
    }
};
