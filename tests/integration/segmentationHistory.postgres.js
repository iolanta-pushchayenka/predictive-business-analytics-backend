// Run explicitly with node --test tests/integration/segmentationHistory.postgres.js
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { Sequelize } from "sequelize";
import {
    sequelize as db,
    Analysis,
    Segmentation,
    SegmentProfile
} from "../../models/index.js";
import migration from "../../migrations/20261215001100-extend-segmentation-results-for-history.cjs";
import seed from "../../seeders/20261114105514-demo-database-tests.cjs";

import { runSegmentationAnalysis } from "../../src/services/segmentation.service.js";
const require = createRequire(import.meta.url);
const query = async (sql) => (await db.query(sql))[0];
const qi = db.getQueryInterface();
const rejects = (promise, code) =>
    assert.rejects(promise, (error) => error.parent?.code === code);

test("Segmentation history on temporary PostgreSQL tables", async (t) => {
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
    await require("../../migrations/20261214235000-extend-forecast-results-for-history.cjs").up(
        qi
    );
    await seed.up(qi, Sequelize);
    const tables = ["segmentations", "segment_profiles"];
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

    const createAnalysis = async () =>
        (await Analysis.create({ user_id, name: "Segmentation" })).id;
    const legacy = {
        analysis_id: await createAnalysis(),
        cluster_count: 2,
        customers_analyzed: 2,
        silhouette_score: null
    };
    const old = await Segmentation.create(legacy);
    assert.equal((await old.reload()).silhouette_score, null);
    await old.update({ silhouette_score: "-0.1234567890123456789" });
    await rejects(migration.down(qi), "P0001");
    assert.equal(
        (await old.reload()).silhouette_score,
        "-0.1234567890123456789"
    );
    await rejects(Segmentation.create(legacy), "23505");
    await rejects(
        Segmentation.create({ ...legacy, analysis_id: randomUUID() }),
        "23503"
    );
    for (const patch of [
        { iterations: -1 },
        { inertia: -1 },
        { cluster_count: 3 },
        { silhouette_score: 1.1 },
        { mode: "other" }
    ]) {
        await rejects(
            Segmentation.update(patch, {
                where: { id: old.id },
                validate: false
            }),
            "23514"
        );
    }
    for (const name of ["success", "manual"]) {
        const input = require(
            "../../docs/api/examples/segmentation/" + name + "-request.json"
        );
        const { segmentation, metrics } = runSegmentationAnalysis(input);
        assert.deepEqual(
            segmentation,
            require(
                "../../docs/api/examples/segmentation/" +
                    name +
                    "-response.json"
            ).segmentation
        );
        const {
            settings: { mode, k, ...settings },
            dataQuality: { customerCount, ...dataQuality },
            centroids,
            featureNames,
            featureStatistics,
            evaluation,
            profiles
        } = segmentation;
        const { inertia, iterations, converged, silhouetteScore } =
            segmentation.metrics;
        const segmentation_details = {
            settings,
            dataQuality,
            centroids,
            featureNames,
            featureStatistics,
            evaluations: evaluation?.evaluations ?? null,
            metrics
        };
        const { id } = await Segmentation.create({
            analysis_id: await createAnalysis(),
            mode,
            cluster_count: k,
            customers_analyzed: customerCount,
            inertia,
            iterations,
            converged,
            silhouette_score: silhouetteScore,
            segmentation_details
        });
        for (const patch of [
            { customers: [] },
            { centroids: [[1], [2]] },
            { metrics: {} },
            { evaluations: mode === "auto" ? null : [] },
            { dataQuality: { ...dataQuality, issues: [] } }
        ]) {
            await rejects(
                Segmentation.update(
                    {
                        segmentation_details: {
                            ...segmentation_details,
                            ...patch
                        }
                    },
                    { where: { id }, validate: false }
                ),
                "23514"
            );
        }
        const rows = profiles.map((p) => ({
            segmentation_id: id,
            cluster_label: p.cluster,
            customer_count: p.customerCount,
            percentage: p.percentage,
            avg_recency: p.averageRecency,
            avg_frequency: p.averageFrequency,
            avg_monetary: p.averageMonetary,
            total_monetary: p.totalMonetary,
            label: p.label,
            description: p.description,
            relative_recency: p.relativeRfm.recency,
            relative_frequency: p.relativeRfm.frequency,
            relative_monetary: p.relativeRfm.monetary
        }));
        await SegmentProfile.bulkCreate(rows, { validate: true });
        await rejects(SegmentProfile.create(rows[0]), "23505");
        await rejects(
            SegmentProfile.create({
                ...rows[0],
                segmentation_id: randomUUID()
            }),
            "23503"
        );
        for (const patch of [
            { customer_count: 0 },
            { avg_monetary: -1 },
            { percentage: 101 },
            { relative_frequency: "bad" }
        ]) {
            await rejects(
                SegmentProfile.create(
                    { ...rows[0], cluster_label: 10, ...patch },
                    { validate: false }
                ),
                "23514"
            );
        }
        const saved = await Segmentation.findByPk(id);
        const d = saved.segmentation_details;
        const read = (
            await SegmentProfile.findAll({
                where: { segmentation_id: id },
                order: [["cluster_label", "ASC"]]
            })
        ).map((p) => ({
            cluster: p.cluster_label,
            customerCount: p.customer_count,
            percentage: Number(p.percentage),
            averageRecency: Number(p.avg_recency),
            averageFrequency: Number(p.avg_frequency),
            averageMonetary: Number(p.avg_monetary),
            totalMonetary: Number(p.total_monetary),
            label: p.label,
            description: p.description,
            relativeRfm: {
                recency: p.relative_recency,
                frequency: p.relative_frequency,
                monetary: p.relative_monetary
            }
        }));
        const expected = { ...segmentation };
        delete expected.customers;
        assert.deepEqual(d.metrics, metrics);
        assert.deepEqual(
            {
                profiles: read,
                clusterSizes: read.map((p) => p.customerCount),
                settings: {
                    mode: saved.mode,
                    k: saved.cluster_count,
                    ...d.settings
                },
                metrics: {
                    inertia: Number(saved.inertia),
                    iterations: saved.iterations,
                    converged: saved.converged,
                    silhouetteScore: Number(saved.silhouette_score)
                },
                dataQuality: {
                    ...d.dataQuality,
                    customerCount: saved.customers_analyzed
                },
                centroids: d.centroids,
                featureNames: d.featureNames,
                featureStatistics: d.featureStatistics,
                evaluation:
                    d.evaluations === null
                        ? null
                        : {
                              evaluations: d.evaluations,
                              recommendedK: saved.cluster_count,
                              recommendation: d.evaluations.find(
                                  (e) => e.k === saved.cluster_count
                              )
                          }
            },
            expected
        );
    }
    await old.update({ silhouette_score: 0 });
    await rejects(migration.down(qi), "P0001");
});
