import { DataTypes } from "sequelize";

const number = Number.isFinite;
const count = (value) => Number.isInteger(value) && value >= 0;
const text = (value) => typeof value === "string" && value.length > 0;
const list = (check) => (value) =>
    Array.isArray(value) && value.length > 0 && value.every(check);
const record = (fields) => (value) =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === Object.keys(fields).length &&
    Object.entries(fields).every(
        ([key, check]) => Object.hasOwn(value, key) && check(value[key])
    );

const errors = { rmse: number, evaluatedCount: count };
const metrics = record({ ...errors, mae: number });
const windowModel = record({
    predictions: list(record({ date: text, predictedRevenue: number })),
    metrics: (value) => value === null || metrics(value)
});
const period = (check) =>
    record({
        startDate: text,
        endDate: text,
        horizon: count,
        totalDays: count,
        evaluatedDays: count,
        coverage: number,
        windows: list(
            record({
                originDate: text,
                horizon: count,
                coverage: number,
                regression: windowModel,
                naive: windowModel
            })
        ),
        regression: record({ metrics: check }),
        naive: record({ metrics: check })
    });

// Test MAEs and final predictions are stored in relational columns.
const validDetails = record({
    dataQuality: record({
        totalDays: count,
        observedDays: count,
        missingDays: count,
        missingPercentage: number
    }),
    evaluation: record({
        validation: period(metrics),
        test: period(record(errors))
    }),
    model: record({
        method: text,
        intercept: number,
        coefficients: list(number),
        featureCount: count
    }),
    explainability: record({
        method: text,
        backgroundSource: text,
        forecasts: list(
            record({
                date: text,
                method: text,
                featureNames: list(text),
                baseValue: number,
                prediction: number,
                backgroundSize: count,
                backgroundMeans: list(number),
                contributions: list(number)
            })
        ),
        featureImportance: record({
            method: text,
            sampleCount: count,
            backgroundSize: count,
            features: list(
                record({
                    feature: text,
                    index: count,
                    meanAbsoluteShap: number,
                    meanSignedShap: number
                })
            )
        })
    }),
    metrics: record({
        preparationMs: number,
        forecastMs: number,
        totalMs: number
    })
});

export default (sequelize) => {
    const Forecast = sequelize.define(
        "Forecast",
        {
            id: {
                type: DataTypes.UUID,
                allowNull: false,
                primaryKey: true,
                defaultValue: sequelize.literal("gen_random_uuid()")
            },

            analysis_id: {
                type: DataTypes.UUID,
                allowNull: false,
                unique: true
            },

            train_count: {
                type: DataTypes.INTEGER,
                allowNull: false,
                validate: {
                    min: 2
                }
            },

            test_count: {
                type: DataTypes.INTEGER,
                allowNull: false,
                validate: {
                    min: 1
                }
            },

            validation_count: {
                type: DataTypes.INTEGER,
                allowNull: true,
                validate: { isInt: true, min: 1 }
            },

            horizon: {
                type: DataTypes.INTEGER,
                allowNull: true,
                validate: { isInt: true, min: 1 }
            },

            forecast_details: {
                type: DataTypes.JSONB,
                allowNull: true,
                validate: {
                    dashboard(value) {
                        if (value == null) return;
                        if (
                            !validDetails(value) ||
                            this.validation_count == null ||
                            value.explainability.forecasts.length !==
                                this.horizon
                        ) {
                            throw new Error("Invalid forecast_details");
                        }
                    }
                }
            },

            model_mae: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: {
                    isFloat: true,
                    min: 0
                }
            },

            baseline_mae: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: {
                    isFloat: true,
                    min: 0
                }
            }
        },
        {
            tableName: "forecasts",
            timestamps: false
        }
    );

    Forecast.associate = (models) => {
        Forecast.belongsTo(models.Analysis, {
            foreignKey: "analysis_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
        Forecast.hasMany(models.ForecastPoint, {
            foreignKey: "forecast_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
    };

    return Forecast;
};
