# API Architecture Overview

## 1. Overview

The Predictive Business Analytics API is implemented using Node.js and Express.js. It follows a layered architecture that separates HTTP routing, request validation, business logic, and database access.

The backend uses PostgreSQL for data storage and Sequelize ORM for database operations.

The API currently supports health checks, user authentication, dataset validation, exploratory data analysis (EDA), sales forecasting, and customer segmentation. Analysis history remains planned.

## 2. Architecture Diagram

```mermaid
flowchart TD
A["React Frontend / API Client"]
B["Express.js API"]
C["Routes and Middleware"]
D["Controllers"]
E["Services"]
F["analytics-core"]
G["Sequelize Models"]
H[("PostgreSQL Database")]

    A -->|"HTTP / JSON"| B
    B --> C
    C --> D
    D --> E
    E -->|"Analytics"| F
    E -->|"Authentication / Persistence"| G
    G --> H
```

_Figure 1. High-level backend API architecture._

The main architectural components have the following responsibilities:

- **API Client:** Sends HTTP requests and processes API responses.
- **Express Routes and Middleware:** Direct requests to the appropriate handlers and apply authentication, rate limiting, and request-processing middleware.
- **Controllers:** Validate incoming data, invoke the required services, and return HTTP responses.
- **Services:** Implement authentication, data preparation, EDA, forecasting, and customer segmentation.
- **analytics-core:** Provides shared JavaScript algorithms for data preparation and analytical calculations.
- **Sequelize Models:** Provide access to PostgreSQL tables through the ORM.
- **PostgreSQL:** Stores user accounts and other application data.

## 3. Authentication Request Flow

The following diagram illustrates the login and authenticated profile retrieval workflow.

```mermaid
sequenceDiagram
    actor User
    participant Client as React Frontend
    participant API as Express API
    participant Service as Auth Service
    participant DB as PostgreSQL

    User->>Client: Enter email and password
    Client->>API: POST /api/auth/login
    API->>Service: Validate credentials
    Service->>DB: Retrieve user by email
    DB-->>Service: User record
    Service->>Service: Verify password hash
    Service-->>API: User information and JWT
    API-->>Client: 200 OK + JWT
    Client-->>User: Authentication successful

    Client->>API: GET /api/auth/me + Bearer JWT
    API->>API: Verify JWT
    API->>Service: Get authenticated user
    Service->>DB: Retrieve user
    DB-->>Service: User record
    Service-->>API: Public user information
    API-->>Client: 200 OK + user profile
```

_Figure 2. Authentication and protected request sequence._

During login, the backend validates the request, retrieves the user from the database, verifies the password hash, and issues a JWT.

For protected requests, authentication middleware verifies the supplied JWT before the request reaches the protected controller. Invalid or expired tokens result in an HTTP 401 response.

## 4. API Resources

The currently implemented API contains two main resource groups:

| Resource       | Endpoints                                                                                                                 | Purpose                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Health         | `GET /api/health`                                                                                                         | Check HTTP API availability                                           |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`                                                     | Manage registration, authentication, and authenticated user retrieval |
| Analytics      | `POST /api/analyses/validate`, `POST /api/analyses/eda`, `POST /api/analyses/forecast`, `POST /api/analyses/segmentation` | Validate datasets and perform business analytics                      |

The detailed API contracts are defined in [`../openapi.yaml`](../openapi.yaml).

## 5. Current Scope and Future Extensions

Dataset validation, EDA, forecasting, and customer segmentation are implemented using the shared analytics-core library. Analytical requests currently return results without persisting uploaded CSV data or analysis results. Server-side analysis history remains planned.
