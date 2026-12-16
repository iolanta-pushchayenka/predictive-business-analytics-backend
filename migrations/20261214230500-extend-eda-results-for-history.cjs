"use strict";

const arrays = ["monthlySales", "dailySalesByCategory", "monthlySalesByCategory", "salesPerformanceHeatmap"];
const reports = ["revenueConcentration", "correlationAnalysis"];
const keys = [...arrays, ...reports, "monthlyChanges", "metrics"];
const shape = [
    "jsonb_typeof(eda_details) = 'object'",
    `eda_details - ARRAY[${keys.map(key => `'${key}'`).join(", ")}] = '{}'::jsonb`,
    ...arrays.map(key => `jsonb_typeof(eda_details->'${key}') = 'array'`),
    "jsonb_typeof(eda_details->'monthlyChanges') IN ('object', 'null')",
    "jsonb_typeof(eda_details->'metrics') = 'object'",
    ...reports.map(key => `(
        (eda_details->'${key}'->>'status' = 'available' AND eda_details->'${key}'->'reason' = 'null'::jsonb)
        OR (eda_details->'${key}'->>'status' = 'unavailable' AND jsonb_typeof(eda_details->'${key}'->'reason') = 'string')
    )`)
].join(" AND ");

function execute(queryInterface, sql) {
    const { sequelize } = queryInterface;
    return sequelize.transaction(transaction => sequelize.query(sql, { transaction }));
}

module.exports = {
    up(queryInterface) {
        return execute(queryInterface, `
            ALTER TABLE kpi_results
                DROP CONSTRAINT kpi_results_values_check,
                ALTER COLUMN total_revenue TYPE NUMERIC(24,6),
                ALTER COLUMN total_revenue DROP NOT NULL,
                ALTER COLUMN total_orders DROP NOT NULL,
                ADD COLUMN average_order_value NUMERIC(24,2),
                ADD COLUMN eda_details JSONB,
                ADD CONSTRAINT kpi_results_values_check CHECK (
                    total_orders >= 0 AND total_customers >= 0
                    AND total_revenue <> 'NaN' AND average_order_value <> 'NaN'
                ),
                ADD CONSTRAINT kpi_results_details_check CHECK (
                    eda_details IS NULL OR (${shape}) IS TRUE
                );

            ALTER TABLE sales_trend_points
                DROP CONSTRAINT sales_trend_points_revenue_check,
                ALTER COLUMN total_revenue TYPE NUMERIC(24,6),
                ADD CONSTRAINT sales_trend_points_revenue_check CHECK (total_revenue <> 'NaN');

            ALTER TABLE category_sales_points
                DROP CONSTRAINT category_sales_points_values_check,
                ALTER COLUMN total_revenue TYPE NUMERIC(24,6),
                ALTER COLUMN category_name TYPE TEXT,
                ADD COLUMN position INTEGER,
                ADD CONSTRAINT category_sales_points_position_key UNIQUE (analysis_id, position),
                ADD CONSTRAINT category_sales_points_values_check CHECK (
                    total_revenue <> 'NaN' AND length(trim(category_name)) > 0 AND position >= 0
                );

            ALTER TABLE eda_distribution_bins
                DROP CONSTRAINT eda_distribution_bins_values_check,
                ALTER COLUMN bin_start TYPE NUMERIC,
                ALTER COLUMN bin_end TYPE NUMERIC,
                ADD COLUMN range_label TEXT,
                ADD COLUMN axis_label TEXT,
                ADD CONSTRAINT eda_distribution_bins_values_check CHECK (
                    length(trim(metric_name)) > 0 AND bin_index >= 0 AND frequency >= 0
                    AND bin_start <= bin_end AND bin_start > '-Infinity' AND bin_end < 'Infinity'
                );
        `);
    },

    down(queryInterface) {
        // Old constraints reject incompatible rows. Guard against silent rounding and lost fields too.
        return execute(queryInterface, `
            LOCK TABLE kpi_results, sales_trend_points, category_sales_points, eda_distribution_bins
                IN ACCESS EXCLUSIVE MODE;
            DO $$
            BEGIN
                IF EXISTS (SELECT FROM kpi_results WHERE eda_details IS NOT NULL
                    OR average_order_value IS NOT NULL OR total_revenue <> round(total_revenue, 2))
                OR EXISTS (SELECT FROM sales_trend_points WHERE total_revenue <> round(total_revenue, 2))
                OR EXISTS (SELECT FROM category_sales_points WHERE position IS NOT NULL
                    OR length(category_name) > 255 OR total_revenue <> round(total_revenue, 2))
                OR EXISTS (SELECT FROM eda_distribution_bins WHERE range_label IS NOT NULL
                    OR axis_label IS NOT NULL OR bin_start <> round(bin_start, 6) OR bin_end <> round(bin_end, 6))
                THEN RAISE EXCEPTION 'Cannot revert EDA history without data loss';
                END IF;
            END $$;

            ALTER TABLE kpi_results
                DROP CONSTRAINT kpi_results_details_check,
                DROP CONSTRAINT kpi_results_values_check,
                DROP COLUMN eda_details,
                DROP COLUMN average_order_value,
                ALTER COLUMN total_revenue TYPE NUMERIC(18,2),
                ALTER COLUMN total_revenue SET NOT NULL,
                ALTER COLUMN total_orders SET NOT NULL,
                ADD CONSTRAINT kpi_results_values_check CHECK (
                    total_revenue >= 0 AND total_orders >= 0 AND (total_customers IS NULL OR total_customers >= 0)
                );

            ALTER TABLE sales_trend_points
                DROP CONSTRAINT sales_trend_points_revenue_check,
                ALTER COLUMN total_revenue TYPE NUMERIC(18,2),
                ADD CONSTRAINT sales_trend_points_revenue_check CHECK (total_revenue >= 0);

            ALTER TABLE category_sales_points
                DROP CONSTRAINT category_sales_points_position_key,
                DROP CONSTRAINT category_sales_points_values_check,
                DROP COLUMN position,
                ALTER COLUMN category_name TYPE VARCHAR(255),
                ALTER COLUMN total_revenue TYPE NUMERIC(18,2),
                ADD CONSTRAINT category_sales_points_values_check CHECK (
                    total_revenue >= 0 AND length(trim(category_name)) > 0
                );

            ALTER TABLE eda_distribution_bins
                DROP CONSTRAINT eda_distribution_bins_values_check,
                DROP COLUMN range_label,
                DROP COLUMN axis_label,
                ALTER COLUMN bin_start TYPE NUMERIC(20,6),
                ALTER COLUMN bin_end TYPE NUMERIC(20,6),
                ADD CONSTRAINT eda_distribution_bins_values_check CHECK (
                    length(trim(metric_name)) > 0 AND bin_index >= 0 AND bin_start < bin_end AND frequency >= 0
                );
        `);
    }
};
