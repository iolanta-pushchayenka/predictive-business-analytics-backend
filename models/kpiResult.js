import { DataTypes } from "sequelize";

const series = ["monthlySales", "dailySalesByCategory", "monthlySalesByCategory", "salesPerformanceHeatmap"];
const reports = ["revenueConcentration", "correlationAnalysis"];
const keys = [...series, ...reports, "monthlyChanges", "metrics"];

function validateDetails(value) {
    if (value == null) return;
    const object = item => item !== null && typeof item === "object" && !Array.isArray(item);
    const validReport = item => object(item) && (
        (item.status === "available" && item.reason === null) ||
        (item.status === "unavailable" && typeof item.reason === "string")
    );
    if (!object(value) || Object.keys(value).length !== keys.length ||
        !keys.every(key => Object.hasOwn(value, key)) ||
        !series.every(key => Array.isArray(value[key]) && value[key].every(object)) ||
        !reports.every(key => validReport(value[key])) ||
        !(value.monthlyChanges === null || object(value.monthlyChanges)) ||
        !object(value.metrics) || !["preparationMs", "edaMs", "totalMs"].every(key => Number.isFinite(value.metrics[key]))) {
        throw new Error("Invalid EDA dashboard details");
    }
}

export default (sequelize) => {
    const KpiResult = sequelize.define("KpiResult", {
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

        total_revenue: {
            type: DataTypes.DECIMAL(24, 6),
            allowNull: true
        },

        average_order_value: {
            type: DataTypes.DECIMAL(24, 2),
            allowNull: true
        },

        eda_details: {
            type: DataTypes.JSONB,
            allowNull: true,
            validate: {validateDetails}
        },

        total_orders: {
            type: DataTypes.INTEGER,
            allowNull: true,
            validate: {min: 0}
        },

        total_customers: {
            type: DataTypes.INTEGER,
            allowNull: true,
            validate: {min: 0}
        }
    }, {
        tableName: "kpi_results",
        timestamps: false
    });

    KpiResult.associate = (models) => {
        KpiResult.belongsTo(models.Analysis, {foreignKey: "analysis_id", onUpdate: "CASCADE", onDelete: "CASCADE"
        });
    };

    return KpiResult;
};
