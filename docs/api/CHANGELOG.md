# API Changelog

All significant changes to the Predictive Business Analytics API contract are documented in this file.

The project follows the versioning strategy described in [API Versioning Strategy](versioning.md).

## [Unreleased]

## [1.2.0] — 2026-12-27

### Added

- Added authenticated `GET /api/analyses/history` and `GET /api/analyses/history/{analysisId}`.
- Added optional `sessionKey`, `filename` and `name` for server-side EDA, forecasting and segmentation. Successful saves return `analysisId`. A conflicting dataset returns HTTP 409.
- Added `dailySales`, `dailySalesByCategory`, `monthlySalesByCategory`, `salesPerformanceHeatmap`, and `revenueConcentration` to EDA results.
- Added preliminary `salesForecasting` and `customerSegmentation` checks to `analysisEligibility`.

### Documentation

- Synchronized six successful analytical response examples with the updated `analytics-core` results.
- Clarified data preparation, chart availability, forecast evaluation, SHAP explanations, and RFM clustering diagnostics.
- Corrected email normalization guidance and clarified HTTP error responses.

## [1.1.1] — 2026-12-09

### Added

- Added reproducible request and response examples for validation, EDA, forecasting, and customer segmentation.
- Documented nested analytical response fields, including nullable values, forecast evaluation metrics, and SHAP explanations.

### Documentation

- Updated the integration tutorial with a successful 70-day forecast and an insufficient-history example.
- Matched OpenAPI error responses to Express, clarified the scope of `/metrics`, and updated the versioning guide to `1.1.1`.

## [1.1.0] — 2026-12-05

### Added

- `POST /api/analyses/validate` — CSV validation and data preparation.
- `POST /api/analyses/eda` — Exploratory data analysis.
- `POST /api/analyses/forecast` — Sales revenue forecasting.
- `POST /api/analyses/segmentation` — RFM-based customer segmentation using K-means.
- Automatic and manual cluster count selection.
- Silhouette Score, cluster profiles, and business interpretations.
- Computation time metrics for analytical operations.

### Documentation

- Updated OpenAPI specification for analytical endpoints.
- Updated API architecture overview and endpoint documentation.

## [1.0.0] — 2026-11-23

### Added

- `GET /api/health` — API health check.
- `POST /api/auth/register` — User registration and JWT issuance.
- `POST /api/auth/login` — User login and JWT issuance.
- `GET /api/auth/me` — Authenticated user profile retrieval.
- JWT Bearer authentication for protected endpoints.
- Request validation and authentication error responses.
- Authentication rate limiting.
- OpenAPI 3.1.0 specification.
- Interactive Swagger UI documentation available at `/api-docs`.
- Redocly CLI validation configuration.

### Documentation

- Getting Started guide.
- Authentication Integration Tutorial.
- Authentication Guide.
- API Architecture Overview and Sequence Diagram.
- API Versioning Strategy.
