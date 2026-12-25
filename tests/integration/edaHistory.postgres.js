// Run explicitly with node --test tests/integration/edaHistory.postgres.js
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { Sequelize } from "sequelize";
import {
    sequelize as db,
    Analysis,
    KpiResult,
    SalesTrendPoint,
    CategorySalesPoint,
    EdaDistributionBin
} from "../../models/index.js";
import migration from "../../migrations/20261214230500-extend-eda-results-for-history.cjs";
import seed from "../../seeders/20261114105514-demo-database-tests.cjs";

const require = createRequire(import.meta.url);
const query = async (sql) => (await db.query(sql))[0];
const qi = db.getQueryInterface();
const rejects = (promise, code) =>
    assert.rejects(promise, (error) => error.parent?.code === code);

test("EDA history on temporary PostgreSQL tables", async (t) => {
    assert.ok(["localhost", "127.0.0.1", "::1"].includes(db.config.host));
    assert.equal(process.env.NODE_ENV || "development", "development");
    db.addHook("afterConnect", (connection) =>
        connection.query("SET search_path TO pg_temp")
    );
    t.after(() => db.close());
    const [session] = await query(
        "SELECT current_setting('search_path') AS path, current_setting('server_version') AS version"
    );
    assert.equal(session.path, "pg_temp");
    t.diagnostic(session.version);
    const files = readdirSync(
        new URL("../../migrations/", import.meta.url)
    ).sort();
    for (const file of files.filter((name) =>
        /^202611\d+-create-.*\.cjs$/.test(name)
    )) {
        await require("../../migrations/" + file).up(qi, Sequelize);
    }
    // Reproduce the legacy removal without Sequelize's public-qualified removeColumn.
    await query(`ALTER TABLE pg_temp.kpi_results DROP COLUMN average_order_value;
        ALTER TABLE pg_temp.kpi_results ADD CONSTRAINT kpi_results_values_check
        CHECK (total_revenue >= 0 AND total_orders >= 0 AND (total_customers IS NULL OR total_customers >= 0))`);
    await require("../../migrations/20261214223718-extend-analysis-history-metadata.cjs").up(
        qi
    );
    assert.equal(
        (
            await query(
                "SELECT FROM pg_class WHERE relnamespace=pg_my_temp_schema() AND relkind='r' AND relpersistence='t'"
            )
        ).length,
        13
    );
    await seed.up(qi, Sequelize);
    const tables = [
        "kpi_results",
        "sales_trend_points",
        "category_sales_points",
        "eda_distribution_bins"
    ];
    async function snapshot() {
        const rows = [];
        for (const table of tables) {
            rows.push(
                await query(
                    `SELECT to_jsonb(t) AS data FROM pg_temp.${table} t ORDER BY id`
                )
            );
        }
        return rows;
    }
    const before = await snapshot();
    const constraints = () =>
        query(`SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE connamespace=pg_my_temp_schema() AND contype IN ('p','f','u','c') ORDER BY conname`);
    const original = await constraints();
    await migration.up(qi);
    await migration.down(qi);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(await constraints(), original);
    await migration.up(qi);
    await seed.down(qi, Sequelize);
    await seed.up(qi, Sequelize);
    const [{ user_id }] = await query("SELECT user_id FROM analyses LIMIT 1");
    const analysis = async () =>
        (await Analysis.create({ user_id, name: "EDA" })).id;
    const analysis_id = await analysis();
    const row = await KpiResult.create({
        analysis_id,
        total_revenue: null,
        total_orders: null,
        total_customers: null
    });
    await rejects(KpiResult.create({ analysis_id }), "23505");
    await rejects(KpiResult.create({ analysis_id: randomUUID() }), "23503");
    await rejects(
        row.update({ total_orders: -1 }, { validate: false }),
        "23514"
    );
    await rejects(
        row.update({ eda_details: {} }, { validate: false }),
        "23514"
    );
    for (const name of ["success", "missing-order-mapping"]) {
        const { eda, metrics } = require(
            "../../docs/api/examples/eda/" + name + "-response.json"
        );
        const {
            totalRevenue,
            numberOfOrders,
            uniqueCustomers,
            averageOrderValue,
            dailySales,
            salesByCategory,
            salesDistribution,
            ...details
        } = eda;
        const id = await analysis();
        await KpiResult.create({
            analysis_id: id,
            total_revenue: totalRevenue,
            total_orders: numberOfOrders,
            total_customers: uniqueCustomers,
            average_order_value: averageOrderValue,
            eda_details: { ...details, metrics }
        });
        const saved = await KpiResult.findOne({ where: { analysis_id: id } });
        assert.deepEqual(saved.eda_details, { ...details, metrics });
        assert.equal(saved.average_order_value, averageOrderValue);
        assert.equal(saved.total_orders, numberOfOrders);
        await SalesTrendPoint.bulkCreate(
            dailySales.map(({ date, revenue }) => ({
                analysis_id: id,
                sales_date: date,
                total_revenue: revenue
            }))
        );
        await CategorySalesPoint.bulkCreate(
            salesByCategory.map(({ category, revenue }, position) => ({
                analysis_id: id,
                category_name: category,
                total_revenue: revenue,
                position
            }))
        );
        await EdaDistributionBin.bulkCreate(
            salesDistribution.map(
                ({ min, max, count, range, axisLabel }, bin_index) => ({
                    analysis_id: id,
                    metric_name: "sales",
                    bin_index,
                    bin_start: min,
                    bin_end: max,
                    frequency: count,
                    range_label: range,
                    axis_label: axisLabel
                })
            )
        );
        const read = (model, key) =>
            model.findAll({
                where: { analysis_id: id },
                order: [[key, "ASC"]]
            });
        assert.deepEqual(
            (await read(SalesTrendPoint, "sales_date")).map((r) => ({
                date: r.sales_date,
                revenue: Number(r.total_revenue)
            })),
            dailySales
        );
        assert.deepEqual(
            (await read(CategorySalesPoint, "position")).map((r) => ({
                category: r.category_name,
                revenue: Number(r.total_revenue)
            })),
            salesByCategory
        );
        assert.deepEqual(
            (await read(EdaDistributionBin, "bin_index")).map((r) => ({
                min: Number(r.bin_start),
                max: Number(r.bin_end),
                range: r.range_label,
                ...(r.axis_label === null ? {} : { axisLabel: r.axis_label }),
                count: r.frequency
            })),
            salesDistribution
        );
    }
    const total_revenue = "-49999999999999999.123456";
    await row.reload();
    await row.update({ total_revenue, average_order_value: "-1.23" });
    assert.equal((await row.reload()).total_revenue, total_revenue);
    const day = { analysis_id, total_revenue, sales_date: "2026-01-01" };
    await SalesTrendPoint.create(day);
    await rejects(SalesTrendPoint.create(day), "23505");
    const category = {
        analysis_id,
        total_revenue,
        category_name: "A".repeat(300),
        position: 0
    };
    await CategorySalesPoint.create(category);
    await rejects(
        CategorySalesPoint.create({ ...category, category_name: "B" }),
        "23505"
    );
    const bin = {
        analysis_id,
        metric_name: "sales",
        bin_index: 0,
        frequency: 1,
        bin_start: "0.123456789",
        bin_end: "0.123456789"
    };
    assert.equal(
        (await EdaDistributionBin.create(bin)).bin_start,
        bin.bin_start
    );
    await rejects(
        EdaDistributionBin.create({ ...bin, bin_index: 1, bin_end: 0 }),
        "23514"
    );
    await rejects(migration.down(qi), "P0001");
    assert.equal((await row.reload()).average_order_value, "-1.23");
});
