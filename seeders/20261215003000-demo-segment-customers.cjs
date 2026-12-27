"use strict";

// Parent records from 20261114105514-demo-database-tests.cjs.
const segmentationId = "380cf56f-5e17-5ebd-a9a3-1cca81c3f73b";
const profiles = [
    { id: "99dafa9a-b28d-5140-94f8-92b44125b850", count: 23, recency: 4.5, frequency: 8.2, monetary: 430 },
    { id: "ab32294f-c630-56b0-a96e-6f5b1c6afb1f", count: 31, recency: 15.3, frequency: 3.4, monetary: 165 },
    { id: "16472044-26de-5afd-bdd9-520fe83a46c1", count: 10, recency: 28, frequency: 1.2, monetary: 45 }
];
const table = { schema: "public", tableName: "segment_customers" };
const database = "diploma_analytics_history_test";

function customers() {
    const rows = [];
    for (const [label, profile] of profiles.entries()) {
        for (let i = 0; i < profile.count; i++) {
            const position = rows.length;
            // Distribute integer values so the cluster total rounds to the nearest unit.
            const units = (mean) => Math.round((i + 1) * mean) - Math.round(i * mean);
            rows.push({
                id: `70a68a35-45d7-8c12-9dd4-${String(position).padStart(12, "0")}`,
                segmentation_id: segmentationId,
                customer_ref: `Customer ${position + 1}`,
                recency: units(profile.recency),
                frequency: units(profile.frequency),
                monetary: profile.monetary + 2 * i - (profile.count - 1),
                cluster_label: label,
                position
            });
        }
    }
    return rows;
}

async function withTestDatabase({ sequelize }, work) {
    const config = sequelize.config;
    if (
        process.env.NODE_ENV !== "development" ||
        process.env.DB_HOST !== "127.0.0.1" ||
        process.env.DB_PORT !== "55432" ||
        process.env.DB_NAME !== database ||
        sequelize.getDialect() !== "postgres" ||
        config.host !== "127.0.0.1" ||
        Number(config.port) !== 55432 ||
        config.database !== database ||
        config.username !== "migration_user"
    ) {
        throw new Error("Demo customers require the dedicated local history test database.");
    }

    return sequelize.transaction(async (transaction) => {
        const [sessions] = await sequelize.query(
            "SELECT current_database() AS db, session_user AS login, current_user AS role_name",
            { transaction }
        );
        const session = sessions[0];
        if (session.db !== database || session.login !== "migration_user" || session.role_name !== "db_admin") {
            throw new Error("Unexpected database or migration role. Demo customers blocked.");
        }
        await work(transaction);
    });
}

module.exports = {
    async up(qi) {
        await withTestDatabase(qi, async (transaction) => {
            const options = { replacements: { segmentationId }, transaction };
            const [parents] = await qi.sequelize.query(
                `SELECT p.id, p.cluster_label, p.customer_count
                 FROM public.segmentations s
                 JOIN public.segment_profiles p ON p.segmentation_id = s.id
                 WHERE s.id = :segmentationId AND s.cluster_count = 3 AND s.customers_analyzed = 64
                 ORDER BY p.cluster_label
                 FOR UPDATE OF s, p`,
                options
            );
            if (
                parents.length !== profiles.length ||
                parents.some((row, i) => row.id !== profiles[i].id ||
                    row.cluster_label !== i || row.customer_count !== profiles[i].count)
            ) {
                throw new Error("Expected the original demo segmentation and its three profiles.");
            }

            const [existing] = await qi.sequelize.query(
                "SELECT 1 FROM public.segment_customers WHERE segmentation_id = :segmentationId LIMIT 1",
                options
            );
            if (existing.length) {
                throw new Error("The demo segmentation already has customers. No rows inserted.");
            }
            await qi.bulkInsert(table, customers(), { transaction });
        });
    },

    async down(qi, Sequelize) {
        await withTestDatabase(qi, async (transaction) => {
            // Match every generated field to preserve unrelated or subsequently edited rows.
            await qi.bulkDelete(table, { [Sequelize.Op.or]: customers() }, { transaction });
        });
    }
};
