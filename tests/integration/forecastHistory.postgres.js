// Run explicitly with node --test tests/integration/forecastHistory.postgres.js
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { Sequelize } from "sequelize";
import {
    sequelize as db,
    Analysis,
    Forecast,
    ForecastPoint,
    SalesTrendPoint
} from "../../models/index.js";
import migration from "../../migrations/20261214235000-extend-forecast-results-for-history.cjs";
import seed from "../../seeders/20261114105514-demo-database-tests.cjs";

import { runEda } from "../../src/services/eda.service.js";
import { runForecastAnalysis } from "../../src/services/forecast.service.js";
const require = createRequire(import.meta.url);
const query = async (sql) => (await db.query(sql))[0];
const qi = db.getQueryInterface();
const rejects = (promise, code) =>
    assert.rejects(promise, (error) => error.parent?.code === code);

test("Forecast history on temporary PostgreSQL tables", async (t) => {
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
    await require("../../migrations/20261214230500-extend-eda-results-for-history.cjs").up(
        qi
    );
    await seed.up(qi, Sequelize);
    const tables = ["forecasts", "forecast_points"];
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
        (await Analysis.create({ user_id, name: "Forecast" })).id;
    const analysis_id = await analysis();
    const input = require("../../docs/api/examples/forecast/success-request.json");
    const { forecast, metrics } = runForecastAnalysis(input);
    assert.deepEqual(
        forecast,
        require("../../docs/api/examples/forecast/success-response.json")
            .forecast
    );
    const { dataQuality, split, evaluation, finalForecast } =
        structuredClone(forecast);
    const { model, horizon, regression, naive, explainability } = finalForecast;
    const model_mae = evaluation.test.regression.metrics.mae;
    const baseline_mae = evaluation.test.naive.metrics.mae;
    delete evaluation.test.regression.metrics.mae;
    delete evaluation.test.naive.metrics.mae;
    const forecast_details = {
        dataQuality,
        evaluation,
        model,
        explainability,
        metrics
    };
    const values = {
        analysis_id,
        train_count: split.trainDays,
        validation_count: split.validationDays,
        test_count: split.testDays,
        horizon,
        model_mae,
        baseline_mae,
        forecast_details
    };
    const { id: forecast_id } = await Forecast.create(values);
    await rejects(Forecast.create(values), "23505");
    await rejects(
        Forecast.create({ ...values, analysis_id: randomUUID() }),
        "23503"
    );
    for (const patch of [
        { rows: [] },
        { evaluation: {} },
        { explainability: null },
        { metrics: null }
    ]) {
        await rejects(
            Forecast.update(
                { forecast_details: { ...forecast_details, ...patch } },
                { where: { id: forecast_id }, validate: false }
            ),
            "23514"
        );
    }
    const points = regression.map(({ date, predictedRevenue }, i) => {
        assert.equal(date, naive[i].date);
        return {
            forecast_id,
            forecast_date: date,
            predicted_revenue: predictedRevenue,
            baseline_revenue: naive[i].predictedRevenue
        };
    });
    await ForecastPoint.bulkCreate(points);
    await rejects(ForecastPoint.create(points[0]), "23505");
    await rejects(
        ForecastPoint.create({ ...points[0], forecast_id: randomUUID() }),
        "23503"
    );
    const daily = runEda(input).eda.dailySales;
    await SalesTrendPoint.bulkCreate(
        daily.map(({ date, revenue }) => ({
            analysis_id,
            sales_date: date,
            total_revenue: revenue
        }))
    );
    const history = await SalesTrendPoint.findAll({
        where: { analysis_id },
        order: [["sales_date", "ASC"]]
    });
    assert.deepEqual(
        history.map((r) => ({
            date: r.sales_date,
            dailyRevenue: Number(r.total_revenue)
        })),
        daily.map(({ date, revenue }) => ({ date, dailyRevenue: revenue }))
    );
    const saved = await Forecast.findByPk(forecast_id);
    const rows = await ForecastPoint.findAll({
        where: { forecast_id },
        order: [["forecast_date", "ASC"]]
    });
    const details = saved.forecast_details;
    const numeric = (v) => (v === null ? null : Number(v));
    details.evaluation.test.regression.metrics.mae = numeric(saved.model_mae);
    details.evaluation.test.naive.metrics.mae = numeric(saved.baseline_mae);
    const series = (key) =>
        rows.map((r) => ({
            date: r.forecast_date,
            predictedRevenue: numeric(r[key])
        }));
    assert.deepEqual(details.metrics, metrics);
    assert.deepEqual(
        {
            dataQuality: details.dataQuality,
            split: {
                trainDays: saved.train_count,
                validationDays: saved.validation_count,
                testDays: saved.test_count
            },
            evaluation: details.evaluation,
            finalForecast: {
                model: details.model,
                horizon: saved.horizon,
                regression: series("predicted_revenue"),
                naive: series("baseline_revenue"),
                explainability: details.explainability
            }
        },
        forecast
    );
    const other = await Forecast.create({
        analysis_id: await analysis(),
        train_count: 2,
        test_count: 1,
        model_mae: null,
        baseline_mae: 0
    });
    assert.equal(other.model_mae, null);
    assert.equal(Number(other.baseline_mae), 0);
    const point = { forecast_id: other.id, forecast_date: "2025-01-01" };
    await rejects(ForecastPoint.create(point, { validate: false }), "23514");
    const p = await ForecastPoint.create({
        ...point,
        predicted_revenue: null,
        baseline_revenue: "-0.1234567890123456789"
    });
    assert.equal((await p.reload()).baseline_revenue, "-0.1234567890123456789");
    await p.update({
        predicted_revenue: "-12.345678901",
        baseline_revenue: null
    });
    assert.equal((await p.reload()).predicted_revenue, "-12.345678901");
    await rejects(migration.down(qi), "P0001");
    assert.equal((await saved.reload()).horizon, 7);
});
