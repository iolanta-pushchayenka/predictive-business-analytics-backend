import { DataTypes } from "sequelize";

const level = () => ({
    type: DataTypes.TEXT,
    allowNull: true,
    validate: { isIn: [["low", "average", "high"]] }
});
function positive(value) {
    if (value != null && !(Number(value) > 0))
        throw new Error("Expected a positive value");
}

export default (sequelize) => {
    const SegmentProfile = sequelize.define(
        "SegmentProfile",
        {
            id: {
                type: DataTypes.UUID,
                allowNull: false,
                primaryKey: true,
                defaultValue: sequelize.literal("gen_random_uuid()")
            },

            segmentation_id: {
                type: DataTypes.UUID,
                allowNull: false
            },

            cluster_label: {
                type: DataTypes.INTEGER,
                allowNull: false,
                validate: {
                    min: 0
                }
            },

            customer_count: {
                type: DataTypes.INTEGER,
                allowNull: false,
                validate: {
                    min: 1
                }
            },

            avg_recency: {
                type: DataTypes.DECIMAL,
                allowNull: false,
                validate: {
                    min: 0
                }
            },

            avg_frequency: {
                type: DataTypes.DECIMAL,
                allowNull: false,
                validate: {
                    min: 1
                }
            },

            percentage: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: { isFloat: true, positive, max: 100 }
            },
            total_monetary: {
                type: DataTypes.DECIMAL,
                allowNull: true,
                validate: { isFloat: true, positive }
            },
            label: { type: DataTypes.TEXT, allowNull: true },
            description: { type: DataTypes.TEXT, allowNull: true },
            relative_recency: level(),
            relative_frequency: level(),
            relative_monetary: level(),
            avg_monetary: {
                type: DataTypes.DECIMAL,
                allowNull: false,
                validate: {
                    min: 0
                }
            }
        },
        {
            tableName: "segment_profiles",
            timestamps: false,
            indexes: [
                {
                    unique: true,
                    fields: ["segmentation_id", "cluster_label"]
                }
            ]
        }
    );

    SegmentProfile.associate = (models) => {
        SegmentProfile.belongsTo(models.Segmentation, {
            foreignKey: "segmentation_id",
            onUpdate: "CASCADE",
            onDelete: "CASCADE"
        });
    };

    return SegmentProfile;
};
