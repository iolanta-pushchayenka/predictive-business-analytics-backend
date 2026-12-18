// Run explicitly with node --test tests/integration/segmentCustomer.postgres.js
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { Sequelize } from "sequelize";
import {
    sequelize as db,
    Segmentation,
    SegmentCustomer
} from "../../models/index.js";
import migration from "../../migrations/20261215002900-create-segment-customers.cjs";
import seed from "../../seeders/20261114105514-demo-database-tests.cjs";

import config from "../../config/common.cjs";
const require = createRequire(import.meta.url);
const query = async (sql) => (await db.query(sql))[0];
const qi = db.getQueryInterface();
const rejects = (promise, code) =>
    assert.rejects(promise, (error) => error.parent?.code === code);

test("Segment customers on temporary PostgreSQL tables", async (t) => {
    assert.ok(["localhost", "127.0.0.1", "::1"].includes(db.config.host));
    assert.equal(process.env.NODE_ENV || "development", "development");
    const migrationConfig = config.development;
    assert.equal(migrationConfig.username, "migration_user");
    db.addHook("beforeConnect", (options) => {
        options.user = migrationConfig.username;
        options.username = migrationConfig.username;
        options.password = migrationConfig.password;
    });
    db.addHook("afterConnect", async (connection) => {
        await migrationConfig.hooks.afterConnect(connection);
        await connection.query("SET search_path TO pg_temp");
    });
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

    await require("../../migrations/20261215001100-extend-segmentation-results-for-history.cjs").up(
        qi
    );
    await seed.up(qi, Sequelize);
    await migration.up(qi);
    const [table] =
        await query(`SELECT relpersistence,pg_get_userbyid(relowner) AS owner,session_user AS login
        FROM pg_class WHERE oid='pg_temp.segment_customers'::regclass`);
    assert.deepEqual(table, {
        relpersistence: "t",
        owner: "db_admin",
        login: "migration_user"
    });
    const indexes = await query(
        "SELECT pg_get_indexdef(indexrelid) AS definition FROM pg_index WHERE indrelid='pg_temp.segment_customers'::regclass"
    );
    assert.equal(indexes.length, 4);
    assert.ok(
        indexes.some((i) =>
            i.definition.endsWith("(segmentation_id, cluster_label)")
        )
    );

    // pg_temp does not inherit public's ACL. Verify the actual defaults first,
    // then mirror only those grants on this temporary table to test inheritance.
    const acl =
        await query(`SELECT pg_get_userbyid(grantee) AS role,privilege_type AS privilege
        FROM pg_default_acl CROSS JOIN LATERAL aclexplode(defaclacl)
        WHERE defaclrole='db_admin'::regrole AND defaclnamespace='public'::regnamespace
        AND defaclobjtype='r' AND grantee IN ('app_read'::regrole,'app_write'::regrole)`);
    for (const [role, expected] of Object.entries({
        app_read: ["SELECT"],
        app_write: ["DELETE", "INSERT", "SELECT", "UPDATE"]
    })) {
        const grants = acl
            .filter((a) => a.role === role)
            .map((a) => a.privilege)
            .sort();
        assert.deepEqual(grants, expected);
        await query(
            `GRANT ${expected.join(", ")} ON pg_temp.segment_customers TO ${role}`
        );
    }
    const roles = await query(`SELECT rolname,rolsuper,
        has_table_privilege(oid,'pg_temp.segment_customers','SELECT') AS read,
        has_table_privilege(oid,'pg_temp.segment_customers','INSERT') AS insert_ok,
        has_table_privilege(oid,'pg_temp.segment_customers','UPDATE') AS update_ok,
        has_table_privilege(oid,'pg_temp.segment_customers','DELETE') AS delete_ok,
        has_table_privilege(oid,'pg_temp.segment_customers','TRUNCATE') AS truncate_ok
        FROM pg_roles WHERE rolname IN ('app_read','app_write','backend_user')`);
    assert.equal(roles.length, 3);
    for (const role of roles) {
        assert.ok(role.read && !role.rolsuper && !role.truncate_ok);
        for (const key of ["insert_ok", "update_ok", "delete_ok"])
            assert.equal(role[key], role.rolname !== "app_read");
    }

    const parent = await Segmentation.findOne();
    const segmentation_id = parent.id;
    const first = {
        segmentation_id,
        customer_ref: "Customer 1",
        recency: 0,
        frequency: 2,
        monetary: "0.30000000000000004",
        cluster_label: 1,
        position: 0
    };
    const second = {
        ...first,
        customer_ref: "Customer 2",
        position: 1,
        cluster_label: 0,
        recency: 40,
        frequency: 1,
        monetary: "12345678901234567.123456"
    };
    await SegmentCustomer.bulkCreate([second, first], { validate: true });
    const read = await Segmentation.findByPk(segmentation_id, {
        include: SegmentCustomer,
        order: [[SegmentCustomer, "position", "ASC"]]
    });
    const rows = read.SegmentCustomers.map((row) => {
        const values = row.toJSON();
        assert.ok(values.id);
        delete values.id;
        return values;
    });
    assert.deepEqual(rows, [first, second]);
    const extra = { ...first, position: 2, customer_ref: "Customer 3" };
    const insert = (patch) =>
        SegmentCustomer.create({ ...extra, ...patch }, { validate: false });
    for (const patch of [
        { recency: -1 },
        { frequency: 0 },
        { monetary: 0 },
        { monetary: -1 },
        { monetary: "NaN" },
        { cluster_label: -1 },
        { position: -1 },
        { customer_ref: "" },
        { customer_ref: "  " },
        { customer_ref: "\t\n" }
    ]) {
        await rejects(insert(patch), "23514");
    }
    await rejects(insert({ customer_ref: null }), "23502");
    await rejects(insert({ position: 0 }), "23505");
    await rejects(insert({ customer_ref: "Customer 2" }), "23505");
    await rejects(insert({ segmentation_id: randomUUID() }), "23503");
    await rejects(insert({ cluster_label: 3 }), "23503");

    const next = randomUUID();
    await Segmentation.update({ id: next }, { where: { id: segmentation_id } });
    assert.equal(
        await SegmentCustomer.count({ where: { segmentation_id: next } }),
        2
    );
    await Segmentation.destroy({ where: { id: next } });
    assert.equal(await SegmentCustomer.count(), 0);
    await migration.down(qi);
    assert.equal(
        (
            await query(
                "SELECT to_regclass('pg_temp.segment_customers') AS name"
            )
        )[0].name,
        null
    );
    await migration.up(qi);
    assert.equal(await SegmentCustomer.count(), 0);
});
