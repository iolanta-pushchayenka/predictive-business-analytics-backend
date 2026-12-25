"use strict";

// Execute migration SQL inside a transaction.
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
            CREATE TABLE segment_customers (
                id UUID PRIMARY KEY NOT NULL DEFAULT gen_random_uuid(),
                segmentation_id UUID NOT NULL REFERENCES segmentations(id)
                    ON UPDATE CASCADE ON DELETE CASCADE,
                customer_ref TEXT NOT NULL CHECK (customer_ref ~ '[^[:space:]]'),
                recency INTEGER NOT NULL CHECK (recency >= 0),
                frequency INTEGER NOT NULL CHECK (frequency >= 1),
                monetary NUMERIC NOT NULL CHECK (monetary > 0 AND monetary < 'Infinity'),
                cluster_label INTEGER NOT NULL CHECK (cluster_label >= 0),
                position INTEGER NOT NULL CHECK (position >= 0),
                UNIQUE (segmentation_id, position),
                UNIQUE (segmentation_id, customer_ref),
                FOREIGN KEY (segmentation_id, cluster_label)
                    REFERENCES segment_profiles(segmentation_id, cluster_label)
                    DEFERRABLE INITIALLY DEFERRED
            );

            CREATE INDEX segment_customers_segmentation_cluster_idx
                ON segment_customers (segmentation_id, cluster_label);

            -- Allow the Backend write role to work with saved customers.
            GRANT SELECT, INSERT, UPDATE, DELETE
                ON TABLE segment_customers TO app_write;
            `
        );
    },

    down(qi) {
        return execute(qi, "DROP TABLE segment_customers");
    }
};
