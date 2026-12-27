# PostgreSQL OLTP Database Design

## 1. Database Design Overview

The platform uses PostgreSQL 17 with Sequelize to maintain a private analysis history for each user. A typical write creates a history entry or replaces one set of results within an existing entry. Relational keys express ownership across these records, and a transaction makes the entire write visible as one change. These operations fit a relational online transaction processing (OLTP) database.

The 14 application tables in the `public` schema cover user accounts, analysis sessions, dataset metadata and computed results for exploratory data analysis (EDA), sales forecasting and customer segmentation. In server-side analysis mode, several result types can share one session. The database retains dataset characteristics and a fingerprint without storing the original uploaded CSV files.

The [Logical Database Schema](ER_diagram_dimploma.drawio.png) illustrates entity relationships. The [Data Dictionary](data_dictionary.md) documents the current column types, defaults and constraints.

## 2. Database Normalization

The relational design separates account identity from analysis ownership. Each analysis references one user, while its dataset profile and analytical outputs reference the analysis. This lets a user run several analyses without duplicating account data and lets each result type share the same dataset metadata.

| Principle                | Evidence in the relational design                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| First normal form (1NF)  | Each row of `forecast_points` holds a single date and scalar estimates for that date. A longer forecast adds rows instead of additional date columns.                          |
| Second normal form (2NF) | The composite business key `(analysis_id, sales_date)` determines `total_revenue` in `sales_trend_points`. Neither the analysis nor the date alone identifies a daily total.   |
| Third normal form (3NF)  | An analysis ID determines its owner's `user_id`, which in turn determines the account email. Storing email only in `users` removes this transitive dependency from `analyses`. |

The same distinction between record identity and business identity applies to segmentation. A profile has a UUID, but its cluster label identifies a cluster only in combination with the segmentation ID. Customer assignments reference that pair, leaving shared cluster statistics in the profile.

The application also preserves analytical snapshots. Derived measures such as average order value and cluster percentage retain the values reported at calculation time. History retrieval can display these measures without access to the original CSV or a new model run.

Three JSONB columns group nested results that the application reads with their parent record.

- `kpi_results.eda_details` preserves chart series, monthly changes and the availability of optional analyses.
- `forecasts.forecast_details` keeps evaluation windows, model coefficients and forecast explanations together.
- `segmentations.segmentation_details` records the feature statistics, settings, centroids and evaluations needed to interpret a clustering run.

The normal form examples describe the relational core. Derived measures and nested snapshots limit the scope of any strict 3NF assessment.

## 3. Data Integrity

Every application table has a UUID primary key. Foreign keys enforce parent relationships, while `NOT NULL` requires each analysis to have an owner. Single-column foreign keys specify both `ON UPDATE CASCADE` and `ON DELETE CASCADE`. For example, removing a forecast removes its dated points.

A unique constraint on `dataset_profiles.analysis_id` allows at most one profile per analysis. The unique pair `(user_id, session_key)` prevents a user from creating duplicate sessions with the same non-null key. The database permits null session keys, but the application requires a valid UUID for session creation and reuse.

The composite foreign key from `segment_customers(segmentation_id, cluster_label)` to `segment_profiles(segmentation_id, cluster_label)` prevents assignments to clusters belonging to another run. It uses `NO ACTION` for updates and deletes. With `DEFERRABLE INITIALLY DEFERRED`, PostgreSQL checks this relationship at transaction commit by default. Every remaining assignment must then match a profile.

**Negative revenue is allowed.** The current EDA revenue checks reject `NaN`. Forecast points require at least one of the model and baseline estimates, and each supplied estimate must be finite. Other `CHECK` constraints require dataset dates to be either both absent or in chronological order and validate JSONB keys, types and array lengths. For example, a forecast's explanation array must match its horizon. The [Data Dictionary](data_dictionary.md) gives the full column-level rules.

## 4. Transaction Management

Each call to [persistAnalysisResult](../../src/services/history/analysisPersistence.service.js) saves **one session and one analytical result type** in a Sequelize-managed transaction. The coordinator passes the same transaction to both services, so the session and result share a commit boundary.

1. **Identify the session.** The [session service](../../src/services/history/analysisSession.service.js) queries by authenticated user ID and session key. It locks an existing analysis with `SELECT ... FOR UPDATE`. For a new session, it inserts the analysis and its dataset profile.
2. **Verify reuse.** The service calculates a SHA-256 fingerprint from the rows, columns, mapping and formats. PostgreSQL checks the length of a supplied fingerprint (32 bytes). The service compares the calculated value with the stored one and rejects a mismatch with HTTP 409. Missing fingerprint metadata also prevents reuse.
3. **Replace one result.** Each writer locks the analysis row before deleting and recreating its own records. The EDA writer replaces KPIs, sales trends, category totals and distribution bins. The forecast writer replaces the forecast and its points. The segmentation writer replaces the run, profiles and assignments. Writes to the same analysis serialize on the row lock, and other result types remain unchanged.
4. **Finish the write.** Sequelize requests `COMMIT` when the callback completes successfully. A callback error triggers `ROLLBACK`, removing uncommitted inserts and undoing deletions. A deferred constraint violation also prevents the transaction from committing.

Two concurrent requests can both find no existing row to lock. The unique session key pair resolves the competing inserts. On a Sequelize uniqueness error, the coordinator retries the operation once in a new transaction, allowing it to find and verify a session created by the other request.

**Test evidence.** The [unit suite](../../tests/unit/analysisPersistence.test.js) simulates transaction outcomes and checks retry handling. The reported local Docker run of the [database test script](../../scripts/test-combined-history.js) on PostgreSQL 17.12 confirmed combined EDA, Forecast and Segmentation persistence and a repeated EDA save without duplicates. A failed initial save rolled back without leaving an analysis. The failed forecast replacement preserved the original forecast ID and points because validation failed before deletion.

A separate rollback test deleted the existing forecast points and confirmed that none remained inside the transaction. Setting `train_count` to 1 then violated `forecasts_values_check` (SQLSTATE `23514`). After rollback, reads outside the transaction confirmed that the forecast and all original points were unchanged.

## 5. Roles and Security

The [role configuration](database_role.sql) creates non-superuser roles and separates reusable privileges from connection accounts.

| Role             | Intended access                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `app_read`       | No login. Schema usage and table reads.                                                           |
| `app_write`      | No login. Schema usage plus `SELECT`, `INSERT`, `UPDATE` and `DELETE`.                            |
| `db_admin`       | No login. All privileges on the `public` schema and ownership of objects created under this role. |
| `backend_user`   | Runtime login with membership in `app_write`.                                                     |
| `migration_user` | Migration login with membership in `db_admin`.                                                    |

The [application connection](../../src/db/sequelize.js) uses runtime credentials. The [migration connection](../../config/common.cjs) uses separate credentials and runs `SET ROLE db_admin` after connecting. The `migration_user` account can switch to `db_admin` but does not automatically inherit its administrative privileges. Both configurations enable certificate verification for production TLS connections.

The role configuration grants access to all 14 application tables, including `segment_customers`. Migration M20 also explicitly grants CRUD privileges on this table to `app_write`. Default privileges apply to future tables created by `db_admin` in the `public` schema but do not modify existing tables retroactively.

**Deployment order.** Default grants can also apply to `SequelizeMeta` when `db_admin` creates it, even though the application table list excludes it.

1. Configure roles, schema permissions and default privileges (sections 1–4 of [database_role.sql](database_role.sql)).
2. Run Sequelize migrations as `migration_user` with `SET ROLE db_admin`.
3. Apply the application table grants in section 5, including `segment_customers`.
4. Once `SequelizeMeta` exists, run section 6 to revoke all privileges on it from `app_read` and `app_write`. Repeat this step if the table is recreated.
5. Verify effective application table permissions and confirm that application roles and `backend_user` have no access to `SequelizeMeta`.

Production privileges were independently inspected in Supabase using read-only PostgreSQL catalog queries. All five roles were confirmed to be non-superusers. The `backend_user` account has CRUD privileges on all 14 application tables but cannot create objects in the `public` schema, truncate `segment_customers` or update `SequelizeMeta`. The `migration_user` account can execute `SET ROLE db_admin` without automatically inheriting its privileges. The missing `SELECT` privilege on `segment_customers` was corrected through a targeted grant executed under `db_admin` in a transaction. A subsequent production verification confirmed that `app_read` can now read the table.

The [authentication service](../../src/services/auth.service.js) uses Argon2id for password hashing. The application scopes history reads to the authenticated user. For customer pseudonymization, the [segmentation service](../../src/services/history/segmentationPersistence.service.js) stores sequential references such as `Customer 1` in place of source identifiers. Their numbering is local to the result.

## 6. Schema Versioning

Git tracks 20 timestamped [Sequelize migrations](../../migrations/). Each file provides an `up` operation for the forward change and a `down` operation for its reversal. Reversing a schema change does not guarantee recovery of dropped data.

The development command `npx sequelize-cli db:migrate --config config/common.cjs --env development` applies pending migrations in timestamp order. Sequelize CLI uses the internal `SequelizeMeta` table to record applied filenames and determine which migrations remain pending.

M16–M20 introduce session metadata, revise the three analytical result structures and add customer assignments. The reported local Docker verification on PostgreSQL 17.12 confirmed that all 20 migrations were registered in `SequelizeMeta`.

### Demonstration Data

For the final schema, apply all 20 migrations before running the two seeders in order on the dedicated local test database.

1. [20261114105514-demo-database-tests.cjs](../../seeders/20261114105514-demo-database-tests.cjs) inserts 30 records across 13 tables.
2. [20261215003000-demo-segment-customers.cjs](../../seeders/20261215003000-demo-segment-customers.cjs) adds 64 customers to the three clusters (23, 31 and 10). It checks the local test connection settings, database name and roles before writing.

Together these datasets contribute 94 records across all 14 application tables. An existing test database may contain additional records. The seeders demonstrate database structure and integrity. The current history API may be unable to reconstruct results from the original legacy records.

## 7. Indexes and Optimization

PostgreSQL automatically creates unique B-tree indexes for primary keys and unique constraints. The session lookup uses both columns of the unique user/session pair. The unique key on `(forecast_id, forecast_date)` also matches retrieval of a single forecast's points in date order.

Two additional B-tree indexes address other access patterns.

- **`analyses_user_created_at_idx`** on `(user_id, created_at DESC)` matches the owner filter and newest-first ordering in the [history query](../../src/services/history/historyRead.service.js). The query uses `id DESC` to break timestamp ties, so the index covers only the leading sort criterion.
- **`segment_customers_segmentation_cluster_idx`** on `(segmentation_id, cluster_label)` lets PostgreSQL locate referencing assignments when a profile key changes or a profile is deleted. Its leading column also matches the deletion of all customer assignments for one segmentation during replacement.

The [customer history query](../../src/services/history/segmentationRead.service.js) filters by segmentation and orders by position. The unique index on `(segmentation_id, position)` matches that specific ordering. These comparisons describe available access paths without assuming a particular query plan or measured speedup.
