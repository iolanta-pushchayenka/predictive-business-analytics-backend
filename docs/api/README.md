# API Documentation

## Overview

This directory contains the API documentation for the **Predictive Business Analytics Platform**, a web application designed to help small businesses analyze sales data and support data-driven decisions.

The backend is developed using Node.js and Express.js, with PostgreSQL for data storage and Sequelize ORM for database operations.

The current API provides user authentication, dataset validation, exploratory data analysis (EDA), and sales forecasting. Analytical calculations are performed using the shared `analytics-core` library.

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

### Analytical API Requests

The four analytical endpoints accept the same JSON request structure:

- `rows` — parsed CSV records.
- `columns` — original CSV column names.
- `mapping` — mapping between CSV columns and required business fields.
- `formats` — selected date and amount formats.

The request requires date and amount mappings. Additional supported mappings include customer ID, order ID, and category.

The backend validates the request before performing calculations. Requests are limited to 50,000 rows, 100 columns, and a 10 MB JSON payload.

### Analytical API Responses

**Dataset Validation**

`POST /api/analyses/validate` returns the prepared dataset, validation results, data-quality information, and computation time.

**Exploratory Data Analysis**

`POST /api/analyses/eda` returns EDA results, data-quality diagnostics, and execution-time metrics.

**Sales Forecasting**

`POST /api/analyses/forecast` returns a seven-day sales forecast generated using linear regression and a naïve baseline, evaluation results, data-quality diagnostics, and execution-time metrics.

Forecasting requires sufficient usable sales history. Requests with insufficient data or an excessive calendar span may return HTTP `422 Unprocessable Content`. The supported calendar span is limited to 1,827 days.

All three analytical endpoints currently perform calculations without persisting the uploaded CSV data or saving analysis results to the database.

Detailed request and response definitions are available in [openapi.yaml](openapi.yaml).

**Customer Segmentation**

`POST /api/analyses/segmentation` performs RFM-based customer clustering using K-means.

The endpoint supports automatic K selection using Silhouette Score and manual selection of K from 2 to 5. It returns customer assignments, segment profiles, business interpretations, clustering metrics, data-quality information, and computation time.

Customer ID and Order ID mappings are required. Segmentation supports up to 2,000 eligible customers.

## API Validation

The OpenAPI specification is maintained in `docs/api/openapi.yaml`.

It can be validated using Redocly CLI from the backend project root:

```bash
npx @redocly/cli lint docs/api/openapi.yaml
```

Project-specific linting configuration is defined in `redocly.yaml` at the repository root.

The current OpenAPI specification has successfully passed Redocly validation.

## Current Scope and Planned API Endpoints

The currently implemented backend supports authentication, dataset preparation, EDA, forecasting and segmentaion.

The following endpoints remain planned for future development:

| Method | Endpoint            | Description                                              |
| ------ | ------------------- | -------------------------------------------------------- |
| GET    | `/api/analyses`     | Retrieve the authenticated user's saved analysis history |
| GET    | `/api/analyses/:id` | Retrieve saved analysis results                          |     |

**Note:** These endpoints are preliminary and have not yet been implemented. Their paths and request/response schemas may change during development. Only implemented endpoints are included in the current OpenAPI specification.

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

The OpenAPI specification documents all currently implemented HTTP endpoints. Some nested analytical response structures are described at a general level and may be refined as the public API contract is finalized.

Analysis history and customer segmentation endpoints have not yet been implemented.

Automated API contract testing and a dedicated documentation CI pipeline have not yet been implemented.

The API currently provides a single documented contract version and does not support multiple concurrently maintained API versions.
