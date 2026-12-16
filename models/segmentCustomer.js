import { DataTypes } from "sequelize";

function integer(min) {
    return {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: { isInt: true, min, max: 2147483647 }
    };
}

export default (sequelize) => {
    const SegmentCustomer = sequelize.define(
        "SegmentCustomer",
        {
            id: {
                type: DataTypes.UUID,
                primaryKey: true,
                allowNull: false,
                defaultValue: sequelize.literal("gen_random_uuid()")
            },
            segmentation_id: {
                type: DataTypes.UUID,
                allowNull: false,
                validate: { isUUID: "all" }
            },
            customer_ref: {
                type: DataTypes.TEXT,
                allowNull: false,
                validate: {
                    nonBlank(value) {
                        if (typeof value !== "string" || !value.trim()) {
                            throw new Error(
                                "customer_ref requires a nonblank pseudonym"
                            );
                        }
                    }
                }
            },
            recency: integer(0),
            frequency: integer(1),
            monetary: {
                type: DataTypes.DECIMAL,
                allowNull: false,
                validate: {
                    isFloat: true,
                    positive(value) {
                        const amount = Number(value);
                        if (!Number.isFinite(amount) || amount <= 0) {
                            throw new Error(
                                "monetary must be finite and positive"
                            );
                        }
                    }
                }
            },
            cluster_label: integer(0),
            position: integer(0)
        },
        {
            tableName: "segment_customers",
            timestamps: false,
            indexes: [
                { unique: true, fields: ["segmentation_id", "position"] },
                { unique: true, fields: ["segmentation_id", "customer_ref"] },
                {
                    name: "segment_customers_segmentation_cluster_idx",
                    fields: ["segmentation_id", "cluster_label"]
                }
            ]
        }
    );
    SegmentCustomer.associate = (models) => {
        SegmentCustomer.belongsTo(models.Segmentation, {
            foreignKey: "segmentation_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
    };
    return SegmentCustomer;
};
