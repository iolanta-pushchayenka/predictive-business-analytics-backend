import { DataTypes } from "sequelize";

export default (sequelize) => {
    const ForecastPoint = sequelize.define(
        "ForecastPoint",
        {
            id: {
                type: DataTypes.UUID,
                allowNull: false,
                primaryKey: true,
                defaultValue: sequelize.literal("gen_random_uuid()")
            },

            forecast_id: {
                type: DataTypes.UUID,
                allowNull: false
            },

            forecast_date: {
                type: DataTypes.DATEONLY,
                allowNull: false
            },

            predicted_revenue: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: { isFloat: true }
            },

            baseline_revenue: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: { isFloat: true }
            }
        },
        {
            tableName: "forecast_points",
            timestamps: false,
            validate: {
                hasPrediction() {
                    if (
                        this.predicted_revenue == null &&
                        this.baseline_revenue == null
                    ) {
                        throw new Error(
                            "A forecast point requires at least one prediction"
                        );
                    }
                }
            },
            indexes: [
                {
                    unique: true,
                    fields: ["forecast_id", "forecast_date"]
                }
            ]
        }
    );

    ForecastPoint.associate = (models) => {
        ForecastPoint.belongsTo(models.Forecast, {
            foreignKey: "forecast_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
    };

    return ForecastPoint;
};
