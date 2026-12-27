# OLTP Requirements Traceability Matrix

## 1. Overview

This matrix covers the transactional database of Predictive Business Analytics. It compares the diploma requirements with the repository files and the reported local results in Section 4. The scope includes 14 application tables in the PostgreSQL `public` schema. Sequelize manages a separate table, `SequelizeMeta`, for migration history.

**IMPLEMENTED** means that the evidence supports the requirement. **PARTIALLY IMPLEMENTED** means that some required work remains. **NOT IMPLEMENTED** means that the feature is absent. **NOT VERIFIED** means that the available evidence is insufficient. **NOT APPLICABLE** indicates an optional or conditional item that the project does not require.

## 2. OLTP Minimum Requirements

### Documentation

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| DOC-01 | Describe layers where relevant, tables, columns, types, keys and data quality. | IMPLEMENTED | [Data dictionary](data_dictionary.md), sections 1–3, and [final DDL](diploma_schema.sql), tables and constraints. | The five functional groups share one schema. The dictionary covers all 14 tables and 107 application columns. |
| DOC-02 | Explain integrity and transaction handling. | IMPLEMENTED | [Database design](database_design.md), sections 3–4, and [persistAnalysisResult](../../src/services/history/analysisPersistence.service.js). | A session and one result type share a transaction. |
| DOC-03 | Present a clear logical schema with the main blocks and relationships. | NOT VERIFIED | [Analysis associations](../../models/analysis.js) and [M20](../../migrations/20261215002900-create-segment-customers.cjs) establish the relationships to check. | The final separately prepared schema and its inclusion in the diploma could not be inspected. |
| DOC-04 | Provide SQL DDL to reproduce the structure. | IMPLEMENTED | [diploma_schema.sql](diploma_schema.sql) defines tables, constraints and indexes through M20. | The schema dump does not populate migration history. A separate restore was not verified. |
| DOC-05 | Provide a separate ER diagram if desired. | NOT APPLICABLE | An [ER image](ER_diagram_dimploma.drawio.png) exists in the repository. | A separate ER diagram is optional. This image does not determine the status of DOC-03. |

### Design

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| DES-01 | Use a modern relational DBMS. | IMPLEMENTED | [Sequelize connection](../../src/db/sequelize.js) uses the PostgreSQL dialect. The [dump header](diploma_schema.sql#L7) identifies PostgreSQL 17.12. | The reported local run used PostgreSQL 17.12. |
| DES-02 | Apply normalization through 3NF. | IMPLEMENTED | [DDL](diploma_schema.sql) separates users, analyses and daily sales. The key `(analysis_id, sales_date)` identifies a daily total. | The assessment covers the relational core. [Design section 2](database_design.md#L11) explains why calculated values and nested snapshots are retained. |
| DES-03 | Use sufficient tables and different relationship types. | IMPLEMENTED | [Analysis](../../models/analysis.js) defines `hasOne` and `hasMany`. [M20](../../migrations/20261215002900-create-segment-customers.cjs) links customers to runs and profiles. | Each analysis has at most one forecast and can have many daily sales rows. |
| DES-04 | Use appropriate data types, PK, FK, NOT NULL, UNIQUE and CHECK constraints. | IMPLEMENTED | [DDL](diploma_schema.sql) includes UUID keys, DATE, NUMERIC and BYTEA. [Customer tests](../../tests/integration/segmentCustomer.postgres.js#L168) cover all five constraint types. | The composite FK checks the cluster within its own segmentation at commit by default. |

### Deployment

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| DEP-01 | Create the schema with migrations or SQL scripts. | IMPLEMENTED | [M01](../../migrations/20261111203939-create-users.cjs) through [M20](../../migrations/20261215002900-create-segment-customers.cjs) provide ordered changes. | All 20 migrations were reported as applied locally. |
| DEP-02 | Maintain migrations and database scripts in Git. | PARTIALLY IMPLEMENTED | Git tracks all 20 [migrations](../../migrations/), [role SQL](database_role.sql) and [DDL](diploma_schema.sql). | The [M20 seeder](../../seeders/20261215003000-demo-segment-customers.cjs) was untracked at review time. Updated SQL and verification files also had pending changes. |

### Test Data

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| DAT-01 | Provide enough records to demonstrate application operations and edge cases. | IMPLEMENTED | [Combined history script](../../scripts/test-combined-history.js) saves current results. [Customer tests](../../tests/integration/segmentCustomer.postgres.js) cover zero, negative, blank, duplicate and missing values. | The two seeders cover all tables. Section 5 explains the limits of legacy records. |
| DAT-02 | Provide repeatable scripts for fixed or reference data where relevant. | IMPLEMENTED | The [original seeder](../../seeders/20261114105514-demo-database-tests.cjs) uses fixed IDs. The [customer seeder](../../seeders/20261215003000-demo-segment-customers.cjs) generates deterministic rows. Both define transactional `up` and `down`. | On the final schema, apply all migrations first, then run the original seeder before the customer seeder. No separate reference dataset is required. |

### Usage

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| USE-01 | Separate read, write and administration privileges. | IMPLEMENTED | [Role script](database_role.sql), sections 1–3, defines `app_read`, `app_write` and `db_admin`. [Migration configuration](../../config/common.cjs) uses `SET ROLE db_admin`. | The membership grants `migration_user` explicit role switching with automatic inheritance disabled. |
| USE-02 | Run the application without superuser privileges. | IMPLEMENTED | [Role script](database_role.sql#L18) creates `backend_user` with `NOSUPERUSER`. [Customer tests](../../tests/integration/segmentCustomer.postgres.js#L113) check `rolsuper`. [Combined history](../../scripts/test-combined-history.js#L91) checks the active user. | Evidence covers the intended configuration and reported local run. Live production credentials and grants were not checked. |
| USE-03 | Maintain permissions for new database objects. | IMPLEMENTED | [Role script](database_role.sql), sections 4–6, sets default and existing table grants. [M20](../../migrations/20261215002900-create-segment-customers.cjs) explicitly grants CRUD to `app_write`. | Defaults apply to future tables created by `db_admin`. Revoke application grants on `SequelizeMeta` after creation or recreation and verify effective access. |
| USE-04 | Store user passwords as secure hashes. | IMPLEMENTED | [Authentication service](../../src/services/auth.service.js#L28) uses Argon2id in `register` and `argon2.verify` in `login`. | The application stores the result in `users.password_hash`. |
| USE-05 | Protect related writes with constraints and transactions. | IMPLEMENTED | [Session service](../../src/services/history/analysisSession.service.js) locks existing analyses and checks fingerprints. [Coordinator](../../src/services/history/analysisPersistence.service.js#L59) passes one transaction to both writers. | The unique user/session pair prevents duplicate non-null sessions. Section 4 covers rollback. |

### Restrictions

For these rows, **IMPLEMENTED** means that the implementation complies with the prohibition. It does not mean that the prohibited practice is present.

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| RES-01 | Do not store plaintext passwords or use obsolete password hashes. | IMPLEMENTED | [register and login](../../src/services/auth.service.js) use Argon2id for application accounts. [Role SQL](database_role.sql) leaves passwords to a separate administrator session. | Synthetic test accounts are database fixtures. They do not demonstrate application login. |
| RES-02 | Do not rely on CSV or Excel as the only storage. | IMPLEMENTED | [getOrCreateAnalysisSession](../../src/services/history/analysisSession.service.js#L64) stores analysis and dataset metadata. [saveEdaResult](../../src/services/history/edaPersistence.service.js#L86) stores calculated results. | [EDA controller](../../src/controllers/eda.controller.js#L20) saves server results when a session key is supplied. Original CSV files are excluded. |
| RES-03 | Do not store unstructured JSON without a justified schema. | IMPLEMENTED | [M17](../../migrations/20261214230500-extend-eda-results-for-history.cjs), [M18](../../migrations/20261214235000-extend-forecast-results-for-history.cjs) and [M19](../../migrations/20261215001100-extend-segmentation-results-for-history.cjs) check JSONB keys, types and selected array lengths. | The three snapshots preserve charts, forecast explanations and clustering details for later retrieval. |
| RES-04 | Do not omit essential keys, constraints or transaction handling. | IMPLEMENTED | [DDL](diploma_schema.sql) defines 14 application PKs and 14 FKs. [Constraint rollback test](../../scripts/test-combined-history.js#L400) verifies recovery after a failed write. | A failed update must restore the deleted points. |

## 3. OLTP Maximum Requirements

| ID | Requirement | Status | Implementation / Evidence | Notes |
|---|---|---|---|---|
| MAX-01 | Use multiple DBMS types when justified. | NOT APPLICABLE | [Connection](../../src/db/sequelize.js) and [DDL](diploma_schema.sql) support relational history and structured result snapshots in PostgreSQL. | No current operation requires a second DBMS. |
| MAX-02 | Introduce data layers when justified. | NOT APPLICABLE | [Session service](../../src/services/history/analysisSession.service.js) and [result coordinator](../../src/services/history/analysisPersistence.service.js) write metadata and results directly. | The application does not retain raw uploads or require a separate staging step. |
| MAX-03 | Document schema versioning through migrations and Git. | IMPLEMENTED | [Design section 6](database_design.md#L86), 20 Git-tracked [migration files](../../migrations/) with `up` and `down`, and [SequelizeMeta](diploma_schema.sql#L50). | Sequelize records applied filenames. DEP-02 separately covers supporting scripts. |
| MAX-04 | Implement and justify indexes. | IMPLEMENTED | [M14](../../migrations/20261114100524-add-analyses-user-created-at-index.cjs) supports the owner filter and newest-first order in [listAnalysisHistory](../../src/services/history/historyRead.service.js#L16). [M20](../../migrations/20261215002900-create-segment-customers.cjs) indexes the composite FK. | [Design section 7](database_design.md#L103) explains the access paths. The history index does not cover the final ID tie-breaker. |
| MAX-05 | Implement database business logic using triggers, stored procedures or user-defined functions. | NOT IMPLEMENTED | No such business objects appear in the [migrations](../../migrations/) or [DDL](diploma_schema.sql). | Administrative `DO` blocks and declarative checks do not meet this requirement. |
| MAX-06 | Use views or materialized views. | NOT IMPLEMENTED | The [DDL](diploma_schema.sql) defines no views. [History queries](../../src/services/history/historyRead.service.js) use Sequelize models directly. | No regular or materialized view is present. |
| MAX-07 | Mask or anonymize personal-data fields. | IMPLEMENTED | [Segmentation writer](../../src/services/history/segmentationPersistence.service.js#L152) replaces source IDs with numbered customer references. [Persistence script](../../scripts/test-segmentation-persistence.js#L143) checks the stored values. | This is pseudonymization within one result. Account emails remain identifiable. |

## 4. Verification Evidence

The following results were previously reported from a local Docker instance of PostgreSQL 17.12. No database operations or tests were independently run while preparing this matrix.

| Check | Reported result |
|---|---|
| Schema deployment | All 20 Sequelize migrations were applied and registered in `SequelizeMeta`. |
| Demonstration data | Both seeders completed successfully. Their 30 and 64 records give 94 demonstration records across 14 application tables. The database may contain other rows. The three customer clusters contained 23, 31 and 10 customers. |
| PostgreSQL integration tests | All four files passed. [EDA](../../tests/integration/edaHistory.postgres.js), [Forecast](../../tests/integration/forecastHistory.postgres.js), [Segmentation](../../tests/integration/segmentationHistory.postgres.js) and [Segment customers](../../tests/integration/segmentCustomer.postgres.js) use temporary PostgreSQL tables. |
| Constraint coverage | The [customer test](../../tests/integration/segmentCustomer.postgres.js#L185) checks duplicate PK and UNIQUE values (`23505`), FK (`23503`), NOT NULL (`23502`) and CHECK (`23514`). It identifies the duplicate PK by `segment_customers_pkey`. |
| [Combined persistence](../../scripts/test-combined-history.js) | EDA, Forecast and Segmentation were saved together in one history entry. Repeating the EDA save did not duplicate results. |
| [Initial transaction rollback](../../scripts/test-combined-history.js#L295) | A failed initial save left no new analysis. |
| [Forecast replacement rollback](../../scripts/test-combined-history.js#L348) | The scenario passed. Validation failed before deletion, so the previous forecast ID and points remained unchanged. |
| [PostgreSQL CHECK rollback](../../scripts/test-combined-history.js#L400) | The test deleted existing forecast points and confirmed zero remaining inside the transaction. Setting `train_count` to 1 violated `forecasts_values_check` (`23514`). After rollback, the forecast and all original points matched their earlier values. |

## 5. Remaining Gaps

### Required before final submission

- Confirm that the final logical schema is included in the diploma and shows all five groups, 14 application tables and the composite customer-to-profile relationship (DOC-03).
- Include the M20 seeder and the reviewed versions of the SQL and verification files in the submitted Git revision so a clean checkout contains the evidence (DEP-02).

### Documentation or demonstration improvements

- Use a result saved by the current application for a history demonstration. Legacy rows may lack JSONB details. [readSavedForecast](../../src/services/history/forecastRead.service.js#L43) reads `details.evaluation` and [readSavedSegmentation](../../src/services/history/segmentationRead.service.js#L71) reads `details.settings`. A missing object can prevent reconstruction even when the row satisfies SQL constraints.

### Optional Maximum enhancements

- MAX-05 and MAX-06 remain open. Consider a database business rule or a reusable history view only if it serves a specific project need. Neither is required for Minimum.

## 6. Final Compliance Summary

The relational design, local deployment, integrity checks and reported transaction tests support OLTP Minimum readiness. Final confirmation depends on DOC-03 and DEP-02. The local results, live production privileges and a separate DDL restore were not independently verified here.

Maximum evidence covers schema versioning, justified indexes and customer identifier masking. Full Maximum compliance is not established because database business routines and views are absent.
