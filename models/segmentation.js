import { DataTypes } from "sequelize";

const nonnegative = (n) => Number.isFinite(n) && n >= 0;
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const features = ["recency", "frequency", "monetary"];
const record = (fields) => (obj) =>
    obj !== null &&
    typeof obj === "object" &&
    !Array.isArray(obj) &&
    Object.keys(obj).length === Object.keys(fields).length &&
    Object.entries(fields).every(
        ([key, check]) => Object.hasOwn(obj, key) && check(obj[key])
    );
const stats = record({ mean: nonnegative, std: nonnegative });
const candidate = record({
    k: count,
    silhouetteScore: (n) =>
        n === null || (Number.isFinite(n) && Math.abs(n) <= 1),
    inertia: nonnegative,
    iterations: count,
    converged: (v) => typeof v === "boolean",
    clusterSizes: (a) => Array.isArray(a) && a.every((n) => count(n) && n > 0),
    minClusterSize: count,
    minClusterPercentage: (n) => nonnegative(n) && n <= 100
});
const valid = record({
    featureNames: (a) =>
        Array.isArray(a) &&
        a.length === 3 &&
        a.every((v, i) => v === features[i]),
    featureStatistics: record({
        recency: stats,
        frequency: stats,
        monetary: stats
    }),
    centroids: (a) =>
        Array.isArray(a) &&
        a.every(
            (row) =>
                Array.isArray(row) &&
                row.length === 3 &&
                row.every(Number.isFinite)
        ),
    settings: record({
        seed: (n) => count(n) && n <= 4294967295,
        maxIterations: (n) => count(n) && n >= 1 && n <= 100,
        tolerance: (n) => nonnegative(n) && n <= 0.001
    }),
    evaluations: (v) => v === null || (Array.isArray(v) && v.every(candidate)),
    dataQuality: record({
        totalRows: count,
        eligibleRows: count,
        excludedRows: count,
        referenceDate: (v) =>
            typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v),
        exclusions: record({
            invalidDate: count,
            invalidAmount: count,
            nonPositiveAmount: count,
            missingCustomerId: count,
            missingOrderId: count
        })
    }),
    metrics: record({
        preparationMs: nonnegative,
        segmentationMs: nonnegative,
        totalMs: nonnegative
    })
});

function validateDetails(value) {
    if (value == null) return;
    if (!valid(value) || value.centroids.length !== this.cluster_count) {
        throw new Error("Invalid segmentation_details");
    }
    const { evaluations } = value;
    if (this.mode === "manual" && evaluations === null) return;
    if (
        this.mode !== "auto" ||
        evaluations?.length !== Math.min(this.customers_analyzed, 5) - 1 ||
        !evaluations.every(
            (e, i) =>
                e.k === i + 2 &&
                e.clusterSizes.length === e.k &&
                e.clusterSizes.reduce((a, b) => a + b, 0) ===
                    this.customers_analyzed &&
                e.minClusterSize === Math.min(...e.clusterSizes)
        )
    ) {
        throw new Error("Invalid segmentation_details evaluations");
    }
}

export default (sequelize) => {
    const Segmentation = sequelize.define(
        "Segmentation",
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

            cluster_count: {
                type: DataTypes.INTEGER,
                allowNull: false,
                validate: {
                    min: 2
                }
            },

            customers_analyzed: {
                type: DataTypes.INTEGER,
                allowNull: false,
                validate: { isInt: true, min: 2 }
            },

            mode: {
                type: DataTypes.TEXT,
                allowNull: true,
                validate: { isIn: [["auto", "manual"]] }
            },
            inertia: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: { isFloat: true, min: 0 }
            },
            iterations: {
                type: DataTypes.INTEGER,
                allowNull: true,
                validate: { isInt: true, min: 0 }
            },
            converged: { type: DataTypes.BOOLEAN, allowNull: true },
            segmentation_details: {
                type: DataTypes.JSONB,
                allowNull: true,
                validate: { validateDetails }
            },

            silhouette_score: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: {
                    isFloat: true,
                    min: -1,
                    max: 1
                }
            }
        },
        {
            tableName: "segmentations",
            timestamps: false,
            validate: {
                clusterRange() {
                    if (
                        this.cluster_count > this.customers_analyzed ||
                        (this.mode != null && this.cluster_count > 5)
                    ) {
                        throw new Error("Invalid cluster_count");
                    }
                }
            }
        }
    );

    Segmentation.associate = (models) => {
        Segmentation.belongsTo(models.Analysis, {
            foreignKey: "analysis_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
        Segmentation.hasMany(models.SegmentProfile, {
            foreignKey: "segmentation_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
        Segmentation.hasMany(models.SegmentCustomer, {
            foreignKey: "segmentation_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
    };

    return Segmentation;
};
