# PostgreSQL Data Dictionary

## 1. Database Overview

The PostgreSQL 17 OLTP database uses the `public` schema to store users, analysis history, dataset metadata and computed analytical results.
Its 14 application tables fall into five functional groups — Users and Analysis History, Dataset Metadata, Exploratory Data Analysis (EDA), Sales Forecasting and Customer Segmentation.
These groups describe application functions and do not represent storage layers.
The database has no separate raw, staging or data mart layers.
The application persists results in server-side analysis mode and does not store original uploaded CSV files in PostgreSQL.

## 2. Data Dictionary

### Users and Analysis History

#### `users`

Stores account email addresses and password hashes.

| Column          | PostgreSQL Type            | Constraints                               |
| --------------- | -------------------------- | ----------------------------------------- |
| `id`            | `UUID`                     | PK, NOT NULL, DEFAULT `gen_random_uuid()` |
| `email`         | `VARCHAR(255)`             | NOT NULL, UNIQUE                          |
| `password_hash` | `TEXT`                     | NOT NULL                                  |
| `created_at`    | `TIMESTAMP WITH TIME ZONE` | NOT NULL, DEFAULT `CURRENT_TIMESTAMP`     |
| `updated_at`    | `TIMESTAMP WITH TIME ZONE` | NOT NULL, DEFAULT `CURRENT_TIMESTAMP`     |

#### `analyses`

Identifies each saved analysis and its owner.

| Column           | PostgreSQL Type            | Constraints                               |
| ---------------- | -------------------------- | ----------------------------------------- |
| `id`             | `UUID`                     | PK, NOT NULL, DEFAULT `gen_random_uuid()` |
| `user_id`        | `UUID`                     | NOT NULL, FK → `users(id)`                |
| `name`           | `VARCHAR(255)`             | NOT NULL                                  |
| `created_at`     | `TIMESTAMP WITH TIME ZONE` | NOT NULL, DEFAULT `CURRENT_TIMESTAMP`     |
| `updated_at`     | `TIMESTAMP WITH TIME ZONE` | NOT NULL, DEFAULT `CURRENT_TIMESTAMP`     |
| `session_key`    | `UUID`                     | NULL                                      |
| `result_version` | `SMALLINT`                 | NOT NULL, DEFAULT `1`, CHECK ≥ 1          |

`UNIQUE (user_id, session_key)`.

### Dataset Metadata

#### `dataset_profiles`

Describes the source dataset for an analysis.

| Column                | PostgreSQL Type | Constraints                                 |
| --------------------- | --------------- | ------------------------------------------- |
| `id`                  | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`   |
| `analysis_id`         | `UUID`          | NOT NULL, FK → `analyses(id)`, UNIQUE       |
| `filename`            | `VARCHAR(255)`  | NULL                                        |
| `total_rows`          | `INTEGER`       | NOT NULL, CHECK ≥ 0                         |
| `total_columns`       | `INTEGER`       | NOT NULL, CHECK ≥ 1                         |
| `min_date`            | `DATE`          | NULL, CHECK both dates NULL or both present |
| `max_date`            | `DATE`          | NULL, CHECK ≥ `min_date` when present       |
| `dataset_fingerprint` | `BYTEA`         | NULL, CHECK exactly 32 bytes                |

### Exploratory Data Analysis (EDA)

#### `kpi_results`

Summarizes sales indicators and supplementary EDA results for an analysis.

| Column                | PostgreSQL Type | Constraints                                                                                                                           |
| --------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`                                                                                             |
| `analysis_id`         | `UUID`          | NOT NULL, FK → `analyses(id)`, UNIQUE                                                                                                 |
| `total_revenue`       | `NUMERIC(24,6)` | NULL, CHECK excludes NaN                                                                                                              |
| `total_orders`        | `INTEGER`       | NULL, CHECK ≥ 0                                                                                                                       |
| `total_customers`     | `INTEGER`       | NULL, CHECK ≥ 0                                                                                                                       |
| `average_order_value` | `NUMERIC(24,2)` | NULL, CHECK excludes NaN                                                                                                              |
| `eda_details`         | `JSONB`         | NULL, CHECK object with sales arrays, metrics, monthly changes (object or JSON null) and consistent availability statuses and reasons |

#### `sales_trend_points`

Records daily revenue by analysis.

| Column          | PostgreSQL Type | Constraints                               |
| --------------- | --------------- | ----------------------------------------- |
| `id`            | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()` |
| `analysis_id`   | `UUID`          | NOT NULL, FK → `analyses(id)`             |
| `sales_date`    | `DATE`          | NOT NULL                                  |
| `total_revenue` | `NUMERIC(24,6)` | NOT NULL, CHECK excludes NaN              |

`UNIQUE (analysis_id, sales_date)`.

#### `category_sales_points`

Records revenue and display order by sales category.

| Column          | PostgreSQL Type | Constraints                                    |
| --------------- | --------------- | ---------------------------------------------- |
| `id`            | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`      |
| `analysis_id`   | `UUID`          | NOT NULL, FK → `analyses(id)`                  |
| `category_name` | `TEXT`          | NOT NULL, CHECK nonempty after trimming spaces |
| `total_revenue` | `NUMERIC(24,6)` | NOT NULL, CHECK excludes NaN                   |
| `position`      | `INTEGER`       | NULL, CHECK ≥ 0                                |

`UNIQUE (analysis_id, category_name)` and `UNIQUE (analysis_id, position)`.

#### `eda_summary_stats`

Defines descriptive statistics for a numeric metric. This relational table contains demonstration records. The current [EDA persistence service](../../src/services/history/edaPersistence.service.js) does not populate it during normal analysis execution.

| Column          | PostgreSQL Type | Constraints                                       |
| --------------- | --------------- | ------------------------------------------------- |
| `id`            | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`         |
| `analysis_id`   | `UUID`          | NOT NULL, FK → `analyses(id)`                     |
| `metric_name`   | `VARCHAR(255)`  | NOT NULL, CHECK nonempty after trimming spaces    |
| `valid_count`   | `INTEGER`       | NOT NULL, CHECK ≥ 1                               |
| `missing_count` | `INTEGER`       | NOT NULL, CHECK ≥ 0                               |
| `min_value`     | `NUMERIC(20,6)` | NOT NULL, CHECK ≤ `max_value`                     |
| `max_value`     | `NUMERIC(20,6)` | NOT NULL                                          |
| `mean_value`    | `NUMERIC(20,6)` | NOT NULL, CHECK within [`min_value`, `max_value`] |
| `median_value`  | `NUMERIC(20,6)` | NOT NULL, CHECK within [`min_value`, `max_value`] |
| `std_dev`       | `NUMERIC(20,6)` | NOT NULL, CHECK ≥ 0                               |

`UNIQUE (analysis_id, metric_name)`.

#### `eda_correlations`

Represents the correlation and observation count for a pair of metrics.

| Column              | PostgreSQL Type | Constraints                                                           |
| ------------------- | --------------- | --------------------------------------------------------------------- |
| `id`                | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`                             |
| `analysis_id`       | `UUID`          | NOT NULL, FK → `analyses(id)`                                         |
| `metric_x`          | `VARCHAR(255)`  | NOT NULL, CHECK nonempty after trimming spaces, `metric_x < metric_y` |
| `metric_y`          | `VARCHAR(255)`  | NOT NULL, CHECK nonempty after trimming spaces                        |
| `correlation_value` | `NUMERIC(10,8)` | NOT NULL, CHECK within [−1, 1]                                        |
| `pair_count`        | `INTEGER`       | NOT NULL, CHECK ≥ 2                                                   |

`UNIQUE (analysis_id, metric_x, metric_y)`.
The table is part of the database schema but is not populated by the current EDA persistence service.

#### `eda_distribution_bins`

Describes a histogram interval and its observation count.

| Column        | PostgreSQL Type | Constraints                                    |
| ------------- | --------------- | ---------------------------------------------- |
| `id`          | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`      |
| `analysis_id` | `UUID`          | NOT NULL, FK → `analyses(id)`                  |
| `metric_name` | `VARCHAR(255)`  | NOT NULL, CHECK nonempty after trimming spaces |
| `bin_index`   | `INTEGER`       | NOT NULL, CHECK ≥ 0                            |
| `bin_start`   | `NUMERIC`       | NOT NULL, CHECK finite, ≤ `bin_end`            |
| `bin_end`     | `NUMERIC`       | NOT NULL, CHECK finite                         |
| `frequency`   | `INTEGER`       | NOT NULL, CHECK ≥ 0                            |
| `range_label` | `TEXT`          | NULL                                           |
| `axis_label`  | `TEXT`          | NULL                                           |

`UNIQUE (analysis_id, metric_name, bin_index)`.

### Sales Forecasting

#### `forecasts`

Summarizes forecast sample sizes, model performance and evaluation details.

| Column             | PostgreSQL Type | Constraints                                                                                                                                                      |
| ------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`                                                                                                                        |
| `analysis_id`      | `UUID`          | NOT NULL, FK → `analyses(id)`, UNIQUE                                                                                                                            |
| `train_count`      | `INTEGER`       | NOT NULL, CHECK ≥ 2                                                                                                                                              |
| `test_count`       | `INTEGER`       | NOT NULL, CHECK ≥ 1                                                                                                                                              |
| `model_mae`        | `NUMERIC`       | NULL, CHECK finite, ≥ 0                                                                                                                                          |
| `baseline_mae`     | `NUMERIC`       | NULL, CHECK finite, ≥ 0                                                                                                                                          |
| `validation_count` | `INTEGER`       | NULL, CHECK ≥ 1                                                                                                                                                  |
| `horizon`          | `INTEGER`       | NULL, CHECK ≥ 1                                                                                                                                                  |
| `forecast_details` | `JSONB`         | NULL, CHECK requires `validation_count` and `horizon`, object with data quality, evaluation, model, explainability and metrics, one explanation per horizon step |

#### `forecast_points`

Records model and baseline revenue estimates by forecast date.

| Column              | PostgreSQL Type | Constraints                                                     |
| ------------------- | --------------- | --------------------------------------------------------------- |
| `id`                | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`                       |
| `forecast_id`       | `UUID`          | NOT NULL, FK → `forecasts(id)`                                  |
| `forecast_date`     | `DATE`          | NOT NULL                                                        |
| `predicted_revenue` | `NUMERIC`       | NULL, CHECK finite, at least one revenue value required per row |
| `baseline_revenue`  | `NUMERIC`       | NULL, CHECK finite                                              |

`UNIQUE (forecast_id, forecast_date)`.

### Customer Segmentation

#### `segmentations`

Describes a clustering run and its evaluation results.

| Column                 | PostgreSQL Type | Constraints                                                                                                                                                                                            |
| ---------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                   | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`                                                                                                                                                              |
| `analysis_id`          | `UUID`          | NOT NULL, FK → `analyses(id)`, UNIQUE                                                                                                                                                                  |
| `cluster_count`        | `INTEGER`       | NOT NULL, CHECK ≥ 2, ≤ 5 when `mode` is set                                                                                                                                                            |
| `customers_analyzed`   | `INTEGER`       | NOT NULL, CHECK ≥ `cluster_count`                                                                                                                                                                      |
| `silhouette_score`     | `NUMERIC`       | NULL, CHECK within [−1, 1]                                                                                                                                                                             |
| `mode`                 | `TEXT`          | NULL, CHECK `auto` or `manual`                                                                                                                                                                         |
| `inertia`              | `NUMERIC`       | NULL, CHECK finite, ≥ 0                                                                                                                                                                                |
| `iterations`           | `INTEGER`       | NULL, CHECK ≥ 0                                                                                                                                                                                        |
| `converged`            | `BOOLEAN`       | NULL                                                                                                                                                                                                   |
| `segmentation_details` | `JSONB`         | NULL, CHECK requires `mode`, object with settings, ordered RFM features, statistics, one numeric triple per cluster, quality and metrics. Evaluations are an array in `auto` and JSON null in `manual` |

#### `segment_profiles`

Summarizes cluster size and recency, frequency and monetary value (RFM) statistics.

| Column               | PostgreSQL Type | Constraints                               |
| -------------------- | --------------- | ----------------------------------------- |
| `id`                 | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()` |
| `segmentation_id`    | `UUID`          | NOT NULL, FK → `segmentations(id)`        |
| `cluster_label`      | `INTEGER`       | NOT NULL, CHECK ≥ 0                       |
| `customer_count`     | `INTEGER`       | NOT NULL, CHECK ≥ 1                       |
| `avg_recency`        | `NUMERIC`       | NOT NULL, CHECK finite, ≥ 0               |
| `avg_frequency`      | `NUMERIC`       | NOT NULL, CHECK finite, ≥ 1               |
| `avg_monetary`       | `NUMERIC`       | NOT NULL, CHECK finite, ≥ 0               |
| `percentage`         | `NUMERIC`       | NULL, CHECK within (0, 100]               |
| `total_monetary`     | `NUMERIC`       | NULL, CHECK finite, > 0                   |
| `label`              | `TEXT`          | NULL                                      |
| `description`        | `TEXT`          | NULL                                      |
| `relative_recency`   | `TEXT`          | NULL, CHECK `low`, `average` or `high`    |
| `relative_frequency` | `TEXT`          | NULL, CHECK `low`, `average` or `high`    |
| `relative_monetary`  | `TEXT`          | NULL, CHECK `low`, `average` or `high`    |

`UNIQUE (segmentation_id, cluster_label)`.

#### `segment_customers`

Links a pseudonymous customer and their RFM values to a cluster.

| Column            | PostgreSQL Type | Constraints                                         |
| ----------------- | --------------- | --------------------------------------------------- |
| `id`              | `UUID`          | PK, NOT NULL, DEFAULT `gen_random_uuid()`           |
| `segmentation_id` | `UUID`          | NOT NULL, FK → `segmentations(id)`                  |
| `customer_ref`    | `TEXT`          | NOT NULL, CHECK contains a non-whitespace character |
| `recency`         | `INTEGER`       | NOT NULL, CHECK ≥ 0                                 |
| `frequency`       | `INTEGER`       | NOT NULL, CHECK ≥ 1                                 |
| `monetary`        | `NUMERIC`       | NOT NULL, CHECK finite, > 0                         |
| `cluster_label`   | `INTEGER`       | NOT NULL, CHECK ≥ 0                                 |
| `position`        | `INTEGER`       | NOT NULL, CHECK ≥ 0                                 |

`UNIQUE (segmentation_id, position)` and `UNIQUE (segmentation_id, customer_ref)`. Composite FK `segment_customers(segmentation_id, cluster_label)` → `segment_profiles(segmentation_id, cluster_label)` is `DEFERRABLE INITIALLY DEFERRED`, checked at commit by default.

## 3. Data Quality Expectations

- PostgreSQL enforces referential integrity. Single-column FKs cascade updates and deletes. The composite profile FK uses `NO ACTION` for both.
- Primary and unique keys prevent duplicate identifiers and duplicate result combinations. NULL session keys and category positions may repeat.
- Database checks enforce numeric bounds and require dataset dates to be absent together or ordered from earliest to latest.
- PostgreSQL checks JSONB keys, value types and selected array lengths against the corresponding result structure.
- Persistence services use transactions to commit related writes together or roll them back on failure.
- The application hashes passwords with Argon2id and replaces customer identifiers with numbered references before persistence.
- PostgreSQL checks fingerprint length. The application compares SHA-256 fingerprints before reusing an analysis session.
- The application excludes original CSV files from database writes.
