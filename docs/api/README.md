# API Documentation

## Overview

This directory contains the API documentation for the **Predictive Business Analytics Platform**, a web application designed to help small businesses analyze sales data and support data-driven decisions.

The backend is developed using Node.js and Express.js, with PostgreSQL for data storage and Sequelize ORM for database operations.

The current API provides user authentication, dataset validation, exploratory data analysis (EDA), sales forecasting, and customer segmentation. Analytical calculations are performed using the shared `analytics-core` library.

The API follows REST principles and is documented using the OpenAPI 3.1.0 specification.

## Interactive API Documentation

The API documentation is available through Swagger UI, which allows developers to explore endpoints, review request and response schemas, and execute HTTP requests.

**Local Swagger UI:**

http://localhost:3000/api-docs

**Deployed Swagger UI:**

https://predictive-business-analytics-backend.onrender.com/api-docs

_Note: The initial request may take longer if the Render service has been inactive, as the server needs time to start._

## Documentation Index

| Document                                               | Description                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| [OpenAPI Specification](openapi.yaml)                  | API endpoints, request and response schemas, authentication, and error codes               |
| [Getting Started](guides/getting-started.md)           | Installation, environment configuration, and local API setup                               |
| [Integration Tutorial](guides/integration-tutorial.md) | Step-by-step user registration, login, JWT authentication, and protected requests          |
| [Architecture Overview](architecture/api-overview.md)  | Backend architecture, request processing, and authentication sequence diagram              |
| [Authentication Guide](guides/authentication.md)       | JWT authentication, protected requests, security considerations, and authentication errors |
| [API Versioning Strategy](versioning.md)               | API version numbering, backward compatibility, and change management                       |
| [API Changelog](CHANGELOG.md)                          | History of API changes and upcoming functionality                                          |

## Available Endpoints

The currently implemented API provides the following operations:

| Method | Endpoint                     | Description                                     | Authentication |
| ------ | ---------------------------- | ----------------------------------------------- | -------------- |
| GET    | `/api/health`                | Check API availability                          | Public         |
| POST   | `/api/auth/register`         | Register a new user                             | Public         |
| POST   | `/api/auth/login`            | Authenticate a user                             | Public         |
| GET    | `/api/auth/me`               | Retrieve the authenticated user's profile       | JWT required   |
| POST   | `/api/analyses/validate`     | Validate and prepare a dataset                  | JWT required   |
| POST   | `/api/analyses/eda`          | Perform exploratory data analysis               | JWT required   |
| POST   | `/api/analyses/forecast`     | Generate a sales revenue forecast               | JWT required   |
| POST   | `/api/analyses/segmentation` | Perform RFM-based K-means customer segmentation | JWT required   |

Protected endpoints require JWT Bearer authentication using the `Authorization` header.

`GET /metrics` is an operational endpoint for the Prometheus-compatible monitoring collector. It requires a separate monitoring Bearer token and is outside the public OpenAPI specification.

### Analytical API Requests

All four analytical endpoints accept these JSON fields:

- `rows` — parsed CSV records.
- `columns` — original CSV column names.
- `mapping` — mapping between CSV columns and required business fields.
- `formats` — selected date and amount formats.

Map `date` and `amount` to distinct existing columns. Segmentation also requires `customerId` and `orderId` and accepts an optional `options` object. The `category` mapping enables category breakdowns.

Use nonempty arrays for `rows` and `columns`. Column names must be unique and nonblank. Row keys must appear in `columns`. Requests are limited to 50,000 rows, 100 columns, and a 10 MB JSON payload.

The request validator accepts strings, finite numbers, and `null` as cell values. **Send monetary amounts as strings** in the selected format. For example, with `formats.amount` set to `dot`, `"120.50"` normalizes to `"120.5"`, while the JSON number `120.50` receives `amountStatus: "invalid"`. Normalized amounts support up to 12 integer digits and 6 decimal places after removing redundant leading and trailing zeros.

### Analytical API Responses

**Dataset Validation**

`POST /api/analyses/validate` returns normalized records in `result.preparedRows` and preparation time in `metrics.computationMs`. An unsupported format setting produces HTTP 400. A valid request containing individual invalid dates or amounts can return HTTP 200 with errors and warnings in `result.issues`.

Each analytical endpoint prepares its own input. Validation returns these diagnostics under `result`. EDA, forecasting, and segmentation return them under the top-level `dataQuality` object.

| Field | What to check |
| --- | --- |
| `report` | Counts of usable records, missing or invalid values, negative and zero amounts, and high-value outliers |
| `issues` | Errors and warnings by one-based record number, including possible duplicates and repeated order IDs |
| `outlierAnalysis` | High amounts above Q3 + 1.5 × IQR. Detection requires at least 20 valid nonnegative amounts and a nonzero interquartile range |
| `analysisEligibility` | Availability, reasons, and eligible and excluded record counts for each operation |
| `integrity` | Internal consistency of prepared records and diagnostics, including any violations |

Eligibility depends on the calculation. A signed amount can contribute to `overallNetSales` even if an invalid date excludes it from `dailySalesTrends`. The other record selections are `salesByCategory`, `customerLinkedSales`, and `customerSalesByDate`. Check `unmappedFields` for missing mappings and `excludedRecords[].reasons` for individual exclusions.

The `salesForecasting` check prepares and splits the daily series. The `customerSegmentation` check examines eligible purchases, customer counts, and distinct RFM values. Both checks are preliminary. Even with `status: "available"`, endpoint limits, model fitting, evaluation, or clustering can still lead to HTTP 422.

**Exploratory Data Analysis**

`POST /api/analyses/eda` returns KPIs and chart data under `eda`. Revenue KPIs such as `totalRevenue` and `averageOrderValue` use decimal strings when available. Chart revenue values are numbers.

| Field | Result |
| --- | --- |
| `dailySales` | Net revenue per observed date with eligible sales |
| `dailySalesByCategory` | Daily net revenue for dated sales with a category |
| `monthlySalesByCategory` | Monthly net revenue for dated sales with a category |
| `salesPerformanceHeatmap` | Total and average daily revenue by year, month, and weekday (Monday = 0, Sunday = 6). Only observed days count toward the average |
| `revenueConcentration` | Revenue share of the top 20% of customers (rounded up by customer count) and the minimum number of customers accounting for at least 80% of revenue |

Revenue concentration requires a passed integrity check, a `customerId` mapping, and dated sales with customer IDs. It includes returns when aggregating each customer's net revenue. The combined total must be positive and each customer's balance must be nonnegative. An order ID is optional. This total can differ from `eda.totalRevenue` because the eligible records differ.

HTTP 200 can include empty chart arrays, `null` KPIs, or `revenueConcentration.status: "unavailable"`. Check `reason` for `integrity_not_passed`, `missing_customer_mapping`, `no_eligible_records`, `non_positive_total_revenue`, or `negative_customer_revenue`.

**Sales Forecasting**

`POST /api/analyses/forecast` predicts the next seven calendar days of net revenue. Ordinary least squares (OLS) linear regression uses a time index and weekday indicators. The naïve baseline repeats the last observed daily revenue.

`forecast.dataQuality` reports total, observed, and missing calendar days and `missingPercentage` (0–100). Missing days remain unknown. The inclusive span from the first to the last eligible date must be **47–1,827 calendar days**. For N days, the chronological split uses `floor(0.70 × N)` for training, `floor(0.15 × N)` for validation, and the remainder for testing. Validation and testing each require at least seven days.

Each OLS fit requires at least eight observed training values and a full-rank design matrix. HTTP 422 can indicate an unsupported span, too few observations, linearly dependent regression features, or a validation or test period without observed values.

`forecast.evaluation` compares both models on validation and test periods using expanding training history and non-overlapping windows of up to seven days. Mean absolute error (`mae`) and root mean squared error (`rmse`) use observed values only. Check `evaluatedCount` and `coverage` (0–1). Individual windows without observations have `null` model metrics.

`forecast.finalForecast` contains seven predictions each in `regression` and `naive`. The final OLS model uses all observed history. Its training features provide the background for linear SHAP. In `explainability.forecasts`, adding the signed contributions to `baseValue` reconstructs each OLS prediction within floating-point precision. `explainability.featureImportance` ranks features by mean absolute contribution across the seven dates and includes the signed mean.

**Customer Segmentation**

`POST /api/analyses/segmentation` clusters **2–2,000 eligible customers** using K-means on standardized RFM features. Recency counts days since each customer's last purchase relative to the latest eligible purchase in the dataset. Frequency counts distinct orders. Monetary value sums positive purchases.

`segmentation.dataQuality` reports the reference date, customer count, and purchase exclusions. Purchases require a valid date, a positive valid amount, and both IDs. The first failed check determines the exclusion reason. Negative amounts have status `negative` and count under `invalidAmount`. Zero amounts count under `nonPositiveAmount`.

| `options` field | Allowed values | Default |
| --- | --- | --- |
| `mode` | `auto` or `manual` | `auto` |
| `k` | Integer 2–5, required in manual mode and forbidden in automatic mode | Selected automatically |
| `seed` | Integer 0–4,294,967,295 | 42 |
| `maxIterations` | Integer 1–100 | 100 |
| `tolerance` | Number 0–0.001 | 0.000001 |

Automatic mode compares K values from 2 through the smaller of 5 and the customer count. It selects the highest Silhouette Score among converged candidates, favoring smaller K on ties. Manual mode returns `segmentation.evaluation: null`. Check `segmentation.settings` for the effective configuration.

`segmentation.featureStatistics` gives the population mean and standard deviation (`std`) before Z-score standardization. Centroids use standardized values. Customer assignments and profiles retain the original RFM units.

`segmentation.metrics` reports separation and cohesion (`silhouetteScore`, −1 to 1), the sum of squared distances to assigned centers (`inertia`), `iterations`, and `converged`. Manual runs can return `converged: false`. Top-level `metrics` measures computation time in milliseconds across all analytical endpoints.

Missing required mappings or invalid options return HTTP 400. HTTP 422 covers customer count limits, insufficient distinct points for K, cluster initialization or repair failures, and automatic selection without a converged candidate.

EDA, forecasting, and segmentation return results without storing the source data or calculation results. Detailed request and response definitions are available in [openapi.yaml](openapi.yaml).

## API Validation

The OpenAPI specification is maintained in `docs/api/openapi.yaml`.

It can be validated using Redocly CLI from the backend project root:

```bash
npm run docs:lint
```

Project-specific linting configuration is defined in `redocly.yaml` at the repository root.

Backend CI runs Redocly and checks the documented analytics examples against HTTP responses from Express. To run the example tests locally:

```bash
npm test -- tests/integration/openapi-examples.test.js
```

## Current Scope and Planned API Endpoints

The following endpoints remain planned for future development:

| Method | Endpoint            | Description                                              |
| ------ | ------------------- | -------------------------------------------------------- |
| GET    | `/api/analyses`     | Retrieve the authenticated user's saved analysis history |
| GET    | `/api/analyses/:id` | Retrieve saved analysis results                          |     |

**Note:** These endpoints are preliminary and have not yet been implemented. Their paths and request/response schemas may change during development. The OpenAPI specification covers the current public API.

Client-side analysis is performed locally in the browser without sending source CSV data or calculated results to the backend for storage.

Analysis history is planned exclusively for server-side processing.

## Documentation Strategy and Maintenance

The API documentation follows a **code-first documentation approach**: endpoints are implemented and tested in the Express backend, and their contracts are documented in the OpenAPI specification.

The following tools and standards are used:

- **OpenAPI 3.1.0** — defines endpoints, request and response schemas, authentication requirements, and error responses.
- **Swagger UI** — provides interactive documentation and allows developers to execute API requests.
- **Redocly CLI** — validates the OpenAPI specification and checks documentation quality.
- **Markdown** — provides developer guides, architecture descriptions, and integration instructions.
- **Mermaid** — visualizes API request flows and authentication processes.

### Naming and Versioning

API endpoints use the `/api` prefix and descriptive resource-based paths.

The documented API contract follows Semantic Versioning (`MAJOR.MINOR.PATCH`). Significant changes are recorded in [CHANGELOG.md](CHANGELOG.md), while versioning rules are described in [versioning.md](versioning.md).

### Documentation Maintenance

API documentation is maintained alongside the backend source code in the same Git repository.

Whenever an endpoint is added or modified:

1. Update the corresponding operation in `openapi.yaml`.
2. Document request parameters, responses, error codes, and authentication requirements.
3. Validate the specification using Redocly CLI.
4. Verify endpoint behavior through API testing.
5. Update relevant guides or architecture documentation when changes affect existing workflows.

This approach helps keep the documentation consistent with the implemented API.

### Current Limitations

The OpenAPI specification documents the public endpoints under `/api`. Analysis History remains planned.

The API currently provides a single documented contract version and does not support multiple concurrently maintained API versions.
