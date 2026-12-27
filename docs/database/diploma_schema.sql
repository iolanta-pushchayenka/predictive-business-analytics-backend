--
-- PostgreSQL database dump
--

\restrict RNUBCFxbFUFB5jlJdjMYQmWMXpyDy9L6uHdvPzrokLKuVr3eodPxLjE8LgyJjXb

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.7

-- Started on 2026-12-26 15:40:56

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- TOC entry 11 (class 2615 OID 2200)
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- TOC entry 3908 (class 0 OID 0)
-- Dependencies: 11
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- TOC entry 280 (class 1259 OID 17661)
-- Name: SequelizeMeta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SequelizeMeta" (
    name character varying(255) NOT NULL
);


--
-- TOC entry 282 (class 1259 OID 17678)
-- Name: analyses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.analyses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    session_key uuid,
    result_version smallint DEFAULT 1 NOT NULL,
    CONSTRAINT analyses_result_version_check CHECK ((result_version >= 1))
);


--
-- TOC entry 286 (class 1259 OID 17734)
-- Name: category_sales_points; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.category_sales_points (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    category_name text NOT NULL,
    total_revenue numeric(24,6) NOT NULL,
    "position" integer,
    CONSTRAINT category_sales_points_values_check CHECK (((total_revenue <> 'NaN'::numeric) AND (length(TRIM(BOTH FROM category_name)) > 0) AND ("position" >= 0)))
);


--
-- TOC entry 283 (class 1259 OID 17691)
-- Name: dataset_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dataset_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    filename character varying(255),
    total_rows integer NOT NULL,
    total_columns integer NOT NULL,
    min_date date,
    max_date date,
    dataset_fingerprint bytea,
    CONSTRAINT dataset_profiles_counts_check CHECK (((total_rows >= 0) AND (total_columns >= 1))),
    CONSTRAINT dataset_profiles_dates_check CHECK ((((min_date IS NULL) AND (max_date IS NULL)) OR ((min_date IS NOT NULL) AND (max_date IS NOT NULL) AND (min_date <= max_date)))),
    CONSTRAINT dataset_profiles_fingerprint_length_check CHECK (((dataset_fingerprint IS NULL) OR (octet_length(dataset_fingerprint) = 32)))
);


--
-- TOC entry 288 (class 1259 OID 17762)
-- Name: eda_correlations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eda_correlations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    metric_x character varying(255) NOT NULL,
    metric_y character varying(255) NOT NULL,
    correlation_value numeric(10,8) NOT NULL,
    pair_count integer NOT NULL,
    CONSTRAINT eda_correlations_values_check CHECK (((length(TRIM(BOTH FROM metric_x)) > 0) AND (length(TRIM(BOTH FROM metric_y)) > 0) AND ((metric_x)::text < (metric_y)::text) AND ((correlation_value >= ('-1'::integer)::numeric) AND (correlation_value <= (1)::numeric)) AND (pair_count >= 2)))
);


--
-- TOC entry 289 (class 1259 OID 17778)
-- Name: eda_distribution_bins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eda_distribution_bins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    metric_name character varying(255) NOT NULL,
    bin_index integer NOT NULL,
    bin_start numeric NOT NULL,
    bin_end numeric NOT NULL,
    frequency integer NOT NULL,
    range_label text,
    axis_label text,
    CONSTRAINT eda_distribution_bins_values_check CHECK (((length(TRIM(BOTH FROM metric_name)) > 0) AND (bin_index >= 0) AND (frequency >= 0) AND (bin_start <= bin_end) AND (bin_start > '-Infinity'::numeric) AND (bin_end < 'Infinity'::numeric)))
);


--
-- TOC entry 287 (class 1259 OID 17748)
-- Name: eda_summary_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eda_summary_stats (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    metric_name character varying(255) NOT NULL,
    valid_count integer NOT NULL,
    missing_count integer NOT NULL,
    min_value numeric(20,6) NOT NULL,
    max_value numeric(20,6) NOT NULL,
    mean_value numeric(20,6) NOT NULL,
    median_value numeric(20,6) NOT NULL,
    std_dev numeric(20,6) NOT NULL,
    CONSTRAINT eda_summary_stats_values_check CHECK (((length(TRIM(BOTH FROM metric_name)) > 0) AND (valid_count >= 1) AND (missing_count >= 0) AND (min_value <= max_value) AND ((mean_value >= min_value) AND (mean_value <= max_value)) AND ((median_value >= min_value) AND (median_value <= max_value)) AND (std_dev >= (0)::numeric)))
);


--
-- TOC entry 291 (class 1259 OID 17806)
-- Name: forecast_points; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.forecast_points (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    forecast_id uuid NOT NULL,
    forecast_date date NOT NULL,
    predicted_revenue numeric,
    baseline_revenue numeric,
    CONSTRAINT forecast_points_revenue_check CHECK ((((predicted_revenue IS NOT NULL) OR (baseline_revenue IS NOT NULL)) AND (predicted_revenue > '-Infinity'::numeric) AND (predicted_revenue < 'Infinity'::numeric) AND (baseline_revenue > '-Infinity'::numeric) AND (baseline_revenue < 'Infinity'::numeric)))
);


--
-- TOC entry 290 (class 1259 OID 17792)
-- Name: forecasts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.forecasts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    train_count integer NOT NULL,
    test_count integer NOT NULL,
    model_mae numeric,
    baseline_mae numeric,
    validation_count integer,
    horizon integer,
    forecast_details jsonb,
    CONSTRAINT forecasts_details_check CHECK (((forecast_details IS NULL) OR (((validation_count IS NOT NULL) AND (horizon IS NOT NULL) AND (jsonb_typeof(forecast_details) = 'object'::text) AND ((forecast_details - ARRAY['dataQuality'::text, 'evaluation'::text, 'model'::text, 'explainability'::text, 'metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof((forecast_details -> 'dataQuality'::text)) = 'object'::text) AND (((forecast_details -> 'dataQuality'::text) - ARRAY['totalDays'::text, 'observedDays'::text, 'missingDays'::text, 'missingPercentage'::text]) = '{}'::jsonb) AND (jsonb_typeof(((forecast_details -> 'dataQuality'::text) -> 'totalDays'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'dataQuality'::text) -> 'observedDays'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'dataQuality'::text) -> 'missingDays'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'dataQuality'::text) -> 'missingPercentage'::text)) = 'number'::text) AND (jsonb_typeof((forecast_details -> 'evaluation'::text)) = 'object'::text) AND (((forecast_details -> 'evaluation'::text) - ARRAY['validation'::text, 'test'::text]) = '{}'::jsonb) AND (jsonb_typeof(((forecast_details -> 'evaluation'::text) -> 'validation'::text)) = 'object'::text) AND ((((forecast_details -> 'evaluation'::text) -> 'validation'::text) - ARRAY['startDate'::text, 'endDate'::text, 'horizon'::text, 'totalDays'::text, 'evaluatedDays'::text, 'coverage'::text, 'windows'::text, 'regression'::text, 'naive'::text]) = '{}'::jsonb) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'startDate'::text)) = 'string'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'endDate'::text)) = 'string'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'horizon'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'totalDays'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'evaluatedDays'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'coverage'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'windows'::text)) = 'array'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text)) = 'object'::text) AND (((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text) - ARRAY['metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof(((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text) -> 'metrics'::text)) = 'object'::text) AND ((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text) -> 'metrics'::text) - ARRAY['rmse'::text, 'evaluatedCount'::text, 'mae'::text]) = '{}'::jsonb) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text) -> 'metrics'::text) -> 'rmse'::text)) = 'number'::text) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text) -> 'metrics'::text) -> 'evaluatedCount'::text)) = 'number'::text) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'regression'::text) -> 'metrics'::text) -> 'mae'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text)) = 'object'::text) AND (((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text) - ARRAY['metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof(((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text) -> 'metrics'::text)) = 'object'::text) AND ((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text) -> 'metrics'::text) - ARRAY['rmse'::text, 'evaluatedCount'::text, 'mae'::text]) = '{}'::jsonb) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text) -> 'metrics'::text) -> 'rmse'::text)) = 'number'::text) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text) -> 'metrics'::text) -> 'evaluatedCount'::text)) = 'number'::text) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'validation'::text) -> 'naive'::text) -> 'metrics'::text) -> 'mae'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'evaluation'::text) -> 'test'::text)) = 'object'::text) AND ((((forecast_details -> 'evaluation'::text) -> 'test'::text) - ARRAY['startDate'::text, 'endDate'::text, 'horizon'::text, 'totalDays'::text, 'evaluatedDays'::text, 'coverage'::text, 'windows'::text, 'regression'::text, 'naive'::text]) = '{}'::jsonb) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'startDate'::text)) = 'string'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'endDate'::text)) = 'string'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'horizon'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'totalDays'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'evaluatedDays'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'coverage'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'windows'::text)) = 'array'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'regression'::text)) = 'object'::text) AND (((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'regression'::text) - ARRAY['metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof(((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'regression'::text) -> 'metrics'::text)) = 'object'::text) AND ((((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'regression'::text) -> 'metrics'::text) - ARRAY['rmse'::text, 'evaluatedCount'::text]) = '{}'::jsonb) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'regression'::text) -> 'metrics'::text) -> 'rmse'::text)) = 'number'::text) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'regression'::text) -> 'metrics'::text) -> 'evaluatedCount'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'naive'::text)) = 'object'::text) AND (((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'naive'::text) - ARRAY['metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof(((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'naive'::text) -> 'metrics'::text)) = 'object'::text) AND ((((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'naive'::text) -> 'metrics'::text) - ARRAY['rmse'::text, 'evaluatedCount'::text]) = '{}'::jsonb) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'naive'::text) -> 'metrics'::text) -> 'rmse'::text)) = 'number'::text) AND (jsonb_typeof((((((forecast_details -> 'evaluation'::text) -> 'test'::text) -> 'naive'::text) -> 'metrics'::text) -> 'evaluatedCount'::text)) = 'number'::text) AND (jsonb_typeof((forecast_details -> 'model'::text)) = 'object'::text) AND (((forecast_details -> 'model'::text) - ARRAY['method'::text, 'intercept'::text, 'coefficients'::text, 'featureCount'::text]) = '{}'::jsonb) AND (jsonb_typeof(((forecast_details -> 'model'::text) -> 'method'::text)) = 'string'::text) AND (jsonb_typeof(((forecast_details -> 'model'::text) -> 'intercept'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'model'::text) -> 'coefficients'::text)) = 'array'::text) AND (jsonb_typeof(((forecast_details -> 'model'::text) -> 'featureCount'::text)) = 'number'::text) AND (jsonb_typeof((forecast_details -> 'explainability'::text)) = 'object'::text) AND (((forecast_details -> 'explainability'::text) - ARRAY['method'::text, 'backgroundSource'::text, 'forecasts'::text, 'featureImportance'::text]) = '{}'::jsonb) AND (jsonb_typeof(((forecast_details -> 'explainability'::text) -> 'method'::text)) = 'string'::text) AND (jsonb_typeof(((forecast_details -> 'explainability'::text) -> 'backgroundSource'::text)) = 'string'::text) AND (jsonb_typeof(((forecast_details -> 'explainability'::text) -> 'forecasts'::text)) = 'array'::text) AND (jsonb_typeof(((forecast_details -> 'explainability'::text) -> 'featureImportance'::text)) = 'object'::text) AND ((((forecast_details -> 'explainability'::text) -> 'featureImportance'::text) - ARRAY['method'::text, 'sampleCount'::text, 'backgroundSize'::text, 'features'::text]) = '{}'::jsonb) AND (jsonb_typeof((((forecast_details -> 'explainability'::text) -> 'featureImportance'::text) -> 'method'::text)) = 'string'::text) AND (jsonb_typeof((((forecast_details -> 'explainability'::text) -> 'featureImportance'::text) -> 'sampleCount'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'explainability'::text) -> 'featureImportance'::text) -> 'backgroundSize'::text)) = 'number'::text) AND (jsonb_typeof((((forecast_details -> 'explainability'::text) -> 'featureImportance'::text) -> 'features'::text)) = 'array'::text) AND (jsonb_typeof((forecast_details -> 'metrics'::text)) = 'object'::text) AND (((forecast_details -> 'metrics'::text) - ARRAY['preparationMs'::text, 'forecastMs'::text, 'totalMs'::text]) = '{}'::jsonb) AND (jsonb_typeof(((forecast_details -> 'metrics'::text) -> 'preparationMs'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'metrics'::text) -> 'forecastMs'::text)) = 'number'::text) AND (jsonb_typeof(((forecast_details -> 'metrics'::text) -> 'totalMs'::text)) = 'number'::text) AND (jsonb_array_length(((forecast_details -> 'explainability'::text) -> 'forecasts'::text)) = horizon)) IS TRUE))),
    CONSTRAINT forecasts_values_check CHECK (((train_count >= 2) AND (test_count >= 1) AND (validation_count >= 1) AND (horizon >= 1) AND (model_mae >= (0)::numeric) AND (model_mae < 'Infinity'::numeric) AND (baseline_mae >= (0)::numeric) AND (baseline_mae < 'Infinity'::numeric)))
);


--
-- TOC entry 284 (class 1259 OID 17706)
-- Name: kpi_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kpi_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    total_revenue numeric(24,6),
    total_orders integer,
    total_customers integer,
    average_order_value numeric(24,2),
    eda_details jsonb,
    CONSTRAINT kpi_results_details_check CHECK (((eda_details IS NULL) OR (((jsonb_typeof(eda_details) = 'object'::text) AND ((eda_details - ARRAY['monthlySales'::text, 'dailySalesByCategory'::text, 'monthlySalesByCategory'::text, 'salesPerformanceHeatmap'::text, 'revenueConcentration'::text, 'correlationAnalysis'::text, 'monthlyChanges'::text, 'metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof((eda_details -> 'monthlySales'::text)) = 'array'::text) AND (jsonb_typeof((eda_details -> 'dailySalesByCategory'::text)) = 'array'::text) AND (jsonb_typeof((eda_details -> 'monthlySalesByCategory'::text)) = 'array'::text) AND (jsonb_typeof((eda_details -> 'salesPerformanceHeatmap'::text)) = 'array'::text) AND (jsonb_typeof((eda_details -> 'monthlyChanges'::text)) = ANY (ARRAY['object'::text, 'null'::text])) AND (jsonb_typeof((eda_details -> 'metrics'::text)) = 'object'::text) AND (((((eda_details -> 'revenueConcentration'::text) ->> 'status'::text) = 'available'::text) AND (((eda_details -> 'revenueConcentration'::text) -> 'reason'::text) = 'null'::jsonb)) OR ((((eda_details -> 'revenueConcentration'::text) ->> 'status'::text) = 'unavailable'::text) AND (jsonb_typeof(((eda_details -> 'revenueConcentration'::text) -> 'reason'::text)) = 'string'::text))) AND (((((eda_details -> 'correlationAnalysis'::text) ->> 'status'::text) = 'available'::text) AND (((eda_details -> 'correlationAnalysis'::text) -> 'reason'::text) = 'null'::jsonb)) OR ((((eda_details -> 'correlationAnalysis'::text) ->> 'status'::text) = 'unavailable'::text) AND (jsonb_typeof(((eda_details -> 'correlationAnalysis'::text) -> 'reason'::text)) = 'string'::text)))) IS TRUE))),
    CONSTRAINT kpi_results_values_check CHECK (((total_orders >= 0) AND (total_customers >= 0) AND (total_revenue <> 'NaN'::numeric) AND (average_order_value <> 'NaN'::numeric)))
);


--
-- TOC entry 285 (class 1259 OID 17720)
-- Name: sales_trend_points; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_trend_points (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    sales_date date NOT NULL,
    total_revenue numeric(24,6) NOT NULL,
    CONSTRAINT sales_trend_points_revenue_check CHECK ((total_revenue <> 'NaN'::numeric))
);


--
-- TOC entry 294 (class 1259 OID 18144)
-- Name: segment_customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.segment_customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    segmentation_id uuid NOT NULL,
    customer_ref text NOT NULL,
    recency integer NOT NULL,
    frequency integer NOT NULL,
    monetary numeric NOT NULL,
    cluster_label integer NOT NULL,
    "position" integer NOT NULL,
    CONSTRAINT segment_customers_cluster_label_check CHECK ((cluster_label >= 0)),
    CONSTRAINT segment_customers_customer_ref_check CHECK ((customer_ref ~ '[^[:space:]]'::text)),
    CONSTRAINT segment_customers_frequency_check CHECK ((frequency >= 1)),
    CONSTRAINT segment_customers_monetary_check CHECK (((monetary > (0)::numeric) AND (monetary < 'Infinity'::numeric))),
    CONSTRAINT segment_customers_position_check CHECK (("position" >= 0)),
    CONSTRAINT segment_customers_recency_check CHECK ((recency >= 0))
);


--
-- TOC entry 293 (class 1259 OID 17834)
-- Name: segment_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.segment_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    segmentation_id uuid NOT NULL,
    cluster_label integer NOT NULL,
    customer_count integer NOT NULL,
    avg_recency numeric NOT NULL,
    avg_frequency numeric NOT NULL,
    avg_monetary numeric NOT NULL,
    percentage numeric,
    total_monetary numeric,
    label text,
    description text,
    relative_recency text,
    relative_frequency text,
    relative_monetary text,
    CONSTRAINT segment_profiles_history_check CHECK (((avg_recency < 'Infinity'::numeric) AND (avg_frequency < 'Infinity'::numeric) AND (avg_monetary < 'Infinity'::numeric) AND (percentage > (0)::numeric) AND (percentage <= (100)::numeric) AND (total_monetary > (0)::numeric) AND (total_monetary < 'Infinity'::numeric) AND (relative_recency = ANY (ARRAY['low'::text, 'average'::text, 'high'::text])) AND (relative_frequency = ANY (ARRAY['low'::text, 'average'::text, 'high'::text])) AND (relative_monetary = ANY (ARRAY['low'::text, 'average'::text, 'high'::text])))),
    CONSTRAINT segment_profiles_values_check CHECK (((cluster_label >= 0) AND (customer_count >= 1) AND (avg_recency >= (0)::numeric) AND (avg_frequency >= (1)::numeric) AND (avg_monetary >= (0)::numeric)))
);


--
-- TOC entry 292 (class 1259 OID 17820)
-- Name: segmentations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.segmentations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    analysis_id uuid NOT NULL,
    cluster_count integer NOT NULL,
    customers_analyzed integer NOT NULL,
    silhouette_score numeric,
    mode text,
    inertia numeric,
    iterations integer,
    converged boolean,
    segmentation_details jsonb,
    CONSTRAINT segmentations_details_check CHECK (((segmentation_details IS NULL) OR (((jsonb_typeof(segmentation_details) = 'object'::text) AND ((segmentation_details - ARRAY['settings'::text, 'featureNames'::text, 'featureStatistics'::text, 'centroids'::text, 'evaluations'::text, 'dataQuality'::text, 'metrics'::text]) = '{}'::jsonb) AND (jsonb_typeof((segmentation_details -> 'settings'::text)) = 'object'::text) AND (((segmentation_details -> 'settings'::text) - ARRAY['seed'::text, 'maxIterations'::text, 'tolerance'::text]) = '{}'::jsonb) AND (jsonb_typeof(((segmentation_details -> 'settings'::text) -> 'seed'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'settings'::text) -> 'maxIterations'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'settings'::text) -> 'tolerance'::text)) = 'number'::text) AND (jsonb_typeof((segmentation_details -> 'featureNames'::text)) = 'array'::text) AND (jsonb_typeof((segmentation_details -> 'featureStatistics'::text)) = 'object'::text) AND (((segmentation_details -> 'featureStatistics'::text) - ARRAY['recency'::text, 'frequency'::text, 'monetary'::text]) = '{}'::jsonb) AND (jsonb_typeof(((segmentation_details -> 'featureStatistics'::text) -> 'recency'::text)) = 'object'::text) AND ((((segmentation_details -> 'featureStatistics'::text) -> 'recency'::text) - ARRAY['mean'::text, 'std'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'featureStatistics'::text) -> 'recency'::text) -> 'mean'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'featureStatistics'::text) -> 'recency'::text) -> 'std'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'featureStatistics'::text) -> 'frequency'::text)) = 'object'::text) AND ((((segmentation_details -> 'featureStatistics'::text) -> 'frequency'::text) - ARRAY['mean'::text, 'std'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'featureStatistics'::text) -> 'frequency'::text) -> 'mean'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'featureStatistics'::text) -> 'frequency'::text) -> 'std'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'featureStatistics'::text) -> 'monetary'::text)) = 'object'::text) AND ((((segmentation_details -> 'featureStatistics'::text) -> 'monetary'::text) - ARRAY['mean'::text, 'std'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'featureStatistics'::text) -> 'monetary'::text) -> 'mean'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'featureStatistics'::text) -> 'monetary'::text) -> 'std'::text)) = 'number'::text) AND (jsonb_typeof((segmentation_details -> 'centroids'::text)) = 'array'::text) AND (jsonb_typeof((segmentation_details -> 'evaluations'::text)) = ANY (ARRAY['array'::text, 'null'::text])) AND (jsonb_typeof((segmentation_details -> 'dataQuality'::text)) = 'object'::text) AND (((segmentation_details -> 'dataQuality'::text) - ARRAY['totalRows'::text, 'eligibleRows'::text, 'excludedRows'::text, 'referenceDate'::text, 'exclusions'::text]) = '{}'::jsonb) AND (jsonb_typeof(((segmentation_details -> 'dataQuality'::text) -> 'totalRows'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'dataQuality'::text) -> 'eligibleRows'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'dataQuality'::text) -> 'excludedRows'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'dataQuality'::text) -> 'referenceDate'::text)) = 'string'::text) AND (jsonb_typeof(((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text)) = 'object'::text) AND ((((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text) - ARRAY['invalidDate'::text, 'invalidAmount'::text, 'nonPositiveAmount'::text, 'missingCustomerId'::text, 'missingOrderId'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text) -> 'invalidDate'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text) -> 'invalidAmount'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text) -> 'nonPositiveAmount'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text) -> 'missingCustomerId'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'dataQuality'::text) -> 'exclusions'::text) -> 'missingOrderId'::text)) = 'number'::text) AND (jsonb_typeof((segmentation_details -> 'metrics'::text)) = 'object'::text) AND (((segmentation_details -> 'metrics'::text) - ARRAY['preparationMs'::text, 'segmentationMs'::text, 'totalMs'::text]) = '{}'::jsonb) AND (jsonb_typeof(((segmentation_details -> 'metrics'::text) -> 'preparationMs'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'metrics'::text) -> 'segmentationMs'::text)) = 'number'::text) AND (jsonb_typeof(((segmentation_details -> 'metrics'::text) -> 'totalMs'::text)) = 'number'::text) AND ((segmentation_details -> 'featureNames'::text) = '["recency", "frequency", "monetary"]'::jsonb) AND (jsonb_array_length((segmentation_details -> 'centroids'::text)) = cluster_count) AND (NOT jsonb_path_exists((segmentation_details -> 'centroids'::text), 'strict $[*]?(@.type() != "array" || @.size() != 3)'::jsonpath)) AND (NOT jsonb_path_exists((segmentation_details -> 'centroids'::text), 'strict $[*][*]?(@.type() != "number")'::jsonpath)) AND
CASE mode
    WHEN 'manual'::text THEN ((segmentation_details -> 'evaluations'::text) = 'null'::jsonb)
    WHEN 'auto'::text THEN ((jsonb_array_length(NULLIF((segmentation_details -> 'evaluations'::text), 'null'::jsonb)) = (LEAST(customers_analyzed, 5) - 1)) AND ((((segmentation_details -> 'evaluations'::text) -> 0) IS NULL) OR ((jsonb_typeof(((segmentation_details -> 'evaluations'::text) -> 0)) = 'object'::text) AND ((((segmentation_details -> 'evaluations'::text) -> 0) - ARRAY['k'::text, 'silhouetteScore'::text, 'inertia'::text, 'iterations'::text, 'converged'::text, 'clusterSizes'::text, 'minClusterSize'::text, 'minClusterPercentage'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'k'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'silhouetteScore'::text)) = ANY (ARRAY['number'::text, 'null'::text])) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'inertia'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'iterations'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'converged'::text)) = 'boolean'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'clusterSizes'::text)) = 'array'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'minClusterSize'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 0) -> 'minClusterPercentage'::text)) = 'number'::text) AND (((((segmentation_details -> 'evaluations'::text) -> 0) ->> 'k'::text))::numeric = (2)::numeric) AND (jsonb_array_length((((segmentation_details -> 'evaluations'::text) -> 0) -> 'clusterSizes'::text)) = 2) AND (NOT jsonb_path_exists((((segmentation_details -> 'evaluations'::text) -> 0) -> 'clusterSizes'::text), 'strict $[*]?(@.type() != "number" || @ < 1)'::jsonpath)))) AND ((((segmentation_details -> 'evaluations'::text) -> 1) IS NULL) OR ((jsonb_typeof(((segmentation_details -> 'evaluations'::text) -> 1)) = 'object'::text) AND ((((segmentation_details -> 'evaluations'::text) -> 1) - ARRAY['k'::text, 'silhouetteScore'::text, 'inertia'::text, 'iterations'::text, 'converged'::text, 'clusterSizes'::text, 'minClusterSize'::text, 'minClusterPercentage'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'k'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'silhouetteScore'::text)) = ANY (ARRAY['number'::text, 'null'::text])) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'inertia'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'iterations'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'converged'::text)) = 'boolean'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'clusterSizes'::text)) = 'array'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'minClusterSize'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 1) -> 'minClusterPercentage'::text)) = 'number'::text) AND (((((segmentation_details -> 'evaluations'::text) -> 1) ->> 'k'::text))::numeric = (3)::numeric) AND (jsonb_array_length((((segmentation_details -> 'evaluations'::text) -> 1) -> 'clusterSizes'::text)) = 3) AND (NOT jsonb_path_exists((((segmentation_details -> 'evaluations'::text) -> 1) -> 'clusterSizes'::text), 'strict $[*]?(@.type() != "number" || @ < 1)'::jsonpath)))) AND ((((segmentation_details -> 'evaluations'::text) -> 2) IS NULL) OR ((jsonb_typeof(((segmentation_details -> 'evaluations'::text) -> 2)) = 'object'::text) AND ((((segmentation_details -> 'evaluations'::text) -> 2) - ARRAY['k'::text, 'silhouetteScore'::text, 'inertia'::text, 'iterations'::text, 'converged'::text, 'clusterSizes'::text, 'minClusterSize'::text, 'minClusterPercentage'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'k'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'silhouetteScore'::text)) = ANY (ARRAY['number'::text, 'null'::text])) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'inertia'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'iterations'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'converged'::text)) = 'boolean'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'clusterSizes'::text)) = 'array'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'minClusterSize'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 2) -> 'minClusterPercentage'::text)) = 'number'::text) AND (((((segmentation_details -> 'evaluations'::text) -> 2) ->> 'k'::text))::numeric = (4)::numeric) AND (jsonb_array_length((((segmentation_details -> 'evaluations'::text) -> 2) -> 'clusterSizes'::text)) = 4) AND (NOT jsonb_path_exists((((segmentation_details -> 'evaluations'::text) -> 2) -> 'clusterSizes'::text), 'strict $[*]?(@.type() != "number" || @ < 1)'::jsonpath)))) AND ((((segmentation_details -> 'evaluations'::text) -> 3) IS NULL) OR ((jsonb_typeof(((segmentation_details -> 'evaluations'::text) -> 3)) = 'object'::text) AND ((((segmentation_details -> 'evaluations'::text) -> 3) - ARRAY['k'::text, 'silhouetteScore'::text, 'inertia'::text, 'iterations'::text, 'converged'::text, 'clusterSizes'::text, 'minClusterSize'::text, 'minClusterPercentage'::text]) = '{}'::jsonb) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'k'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'silhouetteScore'::text)) = ANY (ARRAY['number'::text, 'null'::text])) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'inertia'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'iterations'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'converged'::text)) = 'boolean'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'clusterSizes'::text)) = 'array'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'minClusterSize'::text)) = 'number'::text) AND (jsonb_typeof((((segmentation_details -> 'evaluations'::text) -> 3) -> 'minClusterPercentage'::text)) = 'number'::text) AND (((((segmentation_details -> 'evaluations'::text) -> 3) ->> 'k'::text))::numeric = (5)::numeric) AND (jsonb_array_length((((segmentation_details -> 'evaluations'::text) -> 3) -> 'clusterSizes'::text)) = 5) AND (NOT jsonb_path_exists((((segmentation_details -> 'evaluations'::text) -> 3) -> 'clusterSizes'::text), 'strict $[*]?(@.type() != "number" || @ < 1)'::jsonpath)))))
    ELSE false
END) IS TRUE))),
    CONSTRAINT segmentations_run_check CHECK ((((mode IS NULL) OR ((mode = ANY (ARRAY['auto'::text, 'manual'::text])) AND ((cluster_count >= 2) AND (cluster_count <= 5)))) AND (inertia >= (0)::numeric) AND (inertia < 'Infinity'::numeric) AND (iterations >= 0))),
    CONSTRAINT segmentations_values_check CHECK (((cluster_count >= 2) AND (customers_analyzed >= cluster_count) AND ((silhouette_score IS NULL) OR ((silhouette_score >= ('-1'::integer)::numeric) AND (silhouette_score <= (1)::numeric)))))
);


--
-- TOC entry 281 (class 1259 OID 17666)
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- TOC entry 3677 (class 2606 OID 17665)
-- Name: SequelizeMeta SequelizeMeta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SequelizeMeta"
    ADD CONSTRAINT "SequelizeMeta_pkey" PRIMARY KEY (name);


--
-- TOC entry 3683 (class 2606 OID 17685)
-- Name: analyses analyses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analyses
    ADD CONSTRAINT analyses_pkey PRIMARY KEY (id);


--
-- TOC entry 3686 (class 2606 OID 18086)
-- Name: analyses analyses_user_session_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analyses
    ADD CONSTRAINT analyses_user_session_unique UNIQUE (user_id, session_key);


--
-- TOC entry 3700 (class 2606 OID 18109)
-- Name: category_sales_points category_sales_points_analysis_category_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_sales_points
    ADD CONSTRAINT category_sales_points_analysis_category_unique UNIQUE (analysis_id, category_name);


--
-- TOC entry 3702 (class 2606 OID 17739)
-- Name: category_sales_points category_sales_points_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_sales_points
    ADD CONSTRAINT category_sales_points_pkey PRIMARY KEY (id);


--
-- TOC entry 3704 (class 2606 OID 18111)
-- Name: category_sales_points category_sales_points_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_sales_points
    ADD CONSTRAINT category_sales_points_position_key UNIQUE (analysis_id, "position");


--
-- TOC entry 3688 (class 2606 OID 17698)
-- Name: dataset_profiles dataset_profiles_analysis_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dataset_profiles
    ADD CONSTRAINT dataset_profiles_analysis_id_key UNIQUE (analysis_id);


--
-- TOC entry 3690 (class 2606 OID 17696)
-- Name: dataset_profiles dataset_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dataset_profiles
    ADD CONSTRAINT dataset_profiles_pkey PRIMARY KEY (id);


--
-- TOC entry 3710 (class 2606 OID 17776)
-- Name: eda_correlations eda_correlations_analysis_pair_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_correlations
    ADD CONSTRAINT eda_correlations_analysis_pair_unique UNIQUE (analysis_id, metric_x, metric_y);


--
-- TOC entry 3712 (class 2606 OID 17769)
-- Name: eda_correlations eda_correlations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_correlations
    ADD CONSTRAINT eda_correlations_pkey PRIMARY KEY (id);


--
-- TOC entry 3714 (class 2606 OID 17790)
-- Name: eda_distribution_bins eda_distribution_bins_analysis_metric_index_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_distribution_bins
    ADD CONSTRAINT eda_distribution_bins_analysis_metric_index_unique UNIQUE (analysis_id, metric_name, bin_index);


--
-- TOC entry 3716 (class 2606 OID 17783)
-- Name: eda_distribution_bins eda_distribution_bins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_distribution_bins
    ADD CONSTRAINT eda_distribution_bins_pkey PRIMARY KEY (id);


--
-- TOC entry 3706 (class 2606 OID 17760)
-- Name: eda_summary_stats eda_summary_stats_analysis_metric_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_summary_stats
    ADD CONSTRAINT eda_summary_stats_analysis_metric_unique UNIQUE (analysis_id, metric_name);


--
-- TOC entry 3708 (class 2606 OID 17753)
-- Name: eda_summary_stats eda_summary_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_summary_stats
    ADD CONSTRAINT eda_summary_stats_pkey PRIMARY KEY (id);


--
-- TOC entry 3722 (class 2606 OID 17818)
-- Name: forecast_points forecast_points_forecast_date_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecast_points
    ADD CONSTRAINT forecast_points_forecast_date_unique UNIQUE (forecast_id, forecast_date);


--
-- TOC entry 3724 (class 2606 OID 17811)
-- Name: forecast_points forecast_points_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecast_points
    ADD CONSTRAINT forecast_points_pkey PRIMARY KEY (id);


--
-- TOC entry 3718 (class 2606 OID 17799)
-- Name: forecasts forecasts_analysis_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecasts
    ADD CONSTRAINT forecasts_analysis_id_key UNIQUE (analysis_id);


--
-- TOC entry 3720 (class 2606 OID 17797)
-- Name: forecasts forecasts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecasts
    ADD CONSTRAINT forecasts_pkey PRIMARY KEY (id);


--
-- TOC entry 3692 (class 2606 OID 17713)
-- Name: kpi_results kpi_results_analysis_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kpi_results
    ADD CONSTRAINT kpi_results_analysis_id_key UNIQUE (analysis_id);


--
-- TOC entry 3694 (class 2606 OID 17711)
-- Name: kpi_results kpi_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kpi_results
    ADD CONSTRAINT kpi_results_pkey PRIMARY KEY (id);


--
-- TOC entry 3696 (class 2606 OID 17732)
-- Name: sales_trend_points sales_trend_points_analysis_date_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_trend_points
    ADD CONSTRAINT sales_trend_points_analysis_date_unique UNIQUE (analysis_id, sales_date);


--
-- TOC entry 3698 (class 2606 OID 17725)
-- Name: sales_trend_points sales_trend_points_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_trend_points
    ADD CONSTRAINT sales_trend_points_pkey PRIMARY KEY (id);


--
-- TOC entry 3734 (class 2606 OID 18157)
-- Name: segment_customers segment_customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_customers
    ADD CONSTRAINT segment_customers_pkey PRIMARY KEY (id);


--
-- TOC entry 3737 (class 2606 OID 18161)
-- Name: segment_customers segment_customers_segmentation_id_customer_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_customers
    ADD CONSTRAINT segment_customers_segmentation_id_customer_ref_key UNIQUE (segmentation_id, customer_ref);


--
-- TOC entry 3739 (class 2606 OID 18159)
-- Name: segment_customers segment_customers_segmentation_id_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_customers
    ADD CONSTRAINT segment_customers_segmentation_id_position_key UNIQUE (segmentation_id, "position");


--
-- TOC entry 3730 (class 2606 OID 17839)
-- Name: segment_profiles segment_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_profiles
    ADD CONSTRAINT segment_profiles_pkey PRIMARY KEY (id);


--
-- TOC entry 3732 (class 2606 OID 17846)
-- Name: segment_profiles segment_profiles_segmentation_cluster_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_profiles
    ADD CONSTRAINT segment_profiles_segmentation_cluster_unique UNIQUE (segmentation_id, cluster_label);


--
-- TOC entry 3726 (class 2606 OID 17827)
-- Name: segmentations segmentations_analysis_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segmentations
    ADD CONSTRAINT segmentations_analysis_id_key UNIQUE (analysis_id);


--
-- TOC entry 3728 (class 2606 OID 17825)
-- Name: segmentations segmentations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segmentations
    ADD CONSTRAINT segmentations_pkey PRIMARY KEY (id);


--
-- TOC entry 3679 (class 2606 OID 17677)
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- TOC entry 3681 (class 2606 OID 17675)
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- TOC entry 3684 (class 1259 OID 17848)
-- Name: analyses_user_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX analyses_user_created_at_idx ON public.analyses USING btree (user_id, created_at DESC);


--
-- TOC entry 3735 (class 1259 OID 18172)
-- Name: segment_customers_segmentation_cluster_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX segment_customers_segmentation_cluster_idx ON public.segment_customers USING btree (segmentation_id, cluster_label);


--
-- TOC entry 3740 (class 2606 OID 17686)
-- Name: analyses analyses_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analyses
    ADD CONSTRAINT analyses_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3744 (class 2606 OID 17740)
-- Name: category_sales_points category_sales_points_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_sales_points
    ADD CONSTRAINT category_sales_points_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3741 (class 2606 OID 17699)
-- Name: dataset_profiles dataset_profiles_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dataset_profiles
    ADD CONSTRAINT dataset_profiles_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3746 (class 2606 OID 17770)
-- Name: eda_correlations eda_correlations_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_correlations
    ADD CONSTRAINT eda_correlations_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3747 (class 2606 OID 17784)
-- Name: eda_distribution_bins eda_distribution_bins_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_distribution_bins
    ADD CONSTRAINT eda_distribution_bins_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3745 (class 2606 OID 17754)
-- Name: eda_summary_stats eda_summary_stats_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eda_summary_stats
    ADD CONSTRAINT eda_summary_stats_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3749 (class 2606 OID 17812)
-- Name: forecast_points forecast_points_forecast_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecast_points
    ADD CONSTRAINT forecast_points_forecast_id_fkey FOREIGN KEY (forecast_id) REFERENCES public.forecasts(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3748 (class 2606 OID 17800)
-- Name: forecasts forecasts_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecasts
    ADD CONSTRAINT forecasts_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3742 (class 2606 OID 17714)
-- Name: kpi_results kpi_results_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kpi_results
    ADD CONSTRAINT kpi_results_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3743 (class 2606 OID 17726)
-- Name: sales_trend_points sales_trend_points_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_trend_points
    ADD CONSTRAINT sales_trend_points_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3752 (class 2606 OID 18167)
-- Name: segment_customers segment_customers_segmentation_id_cluster_label_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_customers
    ADD CONSTRAINT segment_customers_segmentation_id_cluster_label_fkey FOREIGN KEY (segmentation_id, cluster_label) REFERENCES public.segment_profiles(segmentation_id, cluster_label) DEFERRABLE INITIALLY DEFERRED;


--
-- TOC entry 3753 (class 2606 OID 18162)
-- Name: segment_customers segment_customers_segmentation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_customers
    ADD CONSTRAINT segment_customers_segmentation_id_fkey FOREIGN KEY (segmentation_id) REFERENCES public.segmentations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3751 (class 2606 OID 17840)
-- Name: segment_profiles segment_profiles_segmentation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segment_profiles
    ADD CONSTRAINT segment_profiles_segmentation_id_fkey FOREIGN KEY (segmentation_id) REFERENCES public.segmentations(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- TOC entry 3750 (class 2606 OID 17828)
-- Name: segmentations segmentations_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.segmentations
    ADD CONSTRAINT segmentations_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.analyses(id) ON UPDATE CASCADE ON DELETE CASCADE;


-- Completed on 2026-12-26 15:40:59

--
-- PostgreSQL database dump complete
--

\unrestrict RNUBCFxbFUFB5jlJdjMYQmWMXpyDy9L6uHdvPzrokLKuVr3eodPxLjE8LgyJjXb

