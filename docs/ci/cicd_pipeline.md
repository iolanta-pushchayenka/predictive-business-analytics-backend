# CI/CD Pipeline Documentation

## 1. Introduction

### 1.1 Purpose of the CI/CD Pipeline

The CI/CD pipeline was implemented for the Predictive Business Analytics web platform to automate code quality checks, testing, application packaging, and deployment. Its main purpose is to detect errors early, reduce manual work, and ensure that new backend changes are verified before being deployed to production.

The pipeline combines Continuous Integration (CI) through GitHub Actions with Continuous Deployment (CD) through Render.

### 1.2 Tools and Technologies

The following tools are used to implement the CI/CD pipeline:

| Tool                 | Purpose                                                    |
| -------------------- | ---------------------------------------------------------- |
| GitHub and Git       | Source code management, version control, and pull requests |
| GitHub Actions       | Automated code checks, testing, and application packaging  |
| Node.js and npm      | Backend runtime and dependency management                  |
| ESLint and Prettier  | Code quality and formatting checks                         |
| Vitest and Supertest | Unit and HTTP integration testing                          |
| npm audit            | Dependency security analysis                               |
| Render               | Automated backend deployment and health checks             |

### 1.3 Repository Structure and CI/CD Scope

The application is divided into three separate GitHub repositories: Frontend, Backend, and Analytics Core.

Each repository is maintained independently, allowing its code and automated workflows to be managed separately.

This document focuses on the **Backend CI/CD pipeline** as the primary implementation demonstrating the CI/CD. It covers automated code checks, testing, application packaging, artifact creation, and deployment to Render.

The Frontend is deployed separately to Vercel, while Analytics Core is maintained as a shared library used by the Frontend and Backend applications.

## 2. CI/CD Pipeline Architecture

### 2.1 Pipeline Diagram

The CI/CD pipeline consists of three Continuous Integration jobs executed through GitHub Actions and a Continuous Deployment process managed by Render.

The diagram below illustrates the pipeline architecture, including automated checks, testing, artifact creation, and production deployment.

```mermaid
flowchart TD
    A["Push / Pull Request"] --> B["GitHub Actions"]

    B --> C["Code Checks<br/>ESLint, Prettier, npm audit"]
    B --> D["Unit and Integration Tests<br/>Vitest, Supertest"]

    C --> E{"Both jobs passed?"}
    D --> E

    E -->|No| F["Pipeline Failed"]
    E -->|Yes| G["Build and Package<br/>Syntax validation"]

    G --> H["Create and Upload Artifact<br/>backend-package.tar.gz"]

    H --> I{"Changes in main?"}

    I -->|No| J["CI Completed"]
    I -->|Yes| K["Render Auto-Deploy<br/>After CI checks pass"]

    K --> L["Install Dependencies and Start Server"]
    L --> M["Health Check<br/>/api/health"]
```

### 2.2 Pipeline Triggers and Execution Flow

The GitHub Actions workflow is configured to run automatically on every push and pull request. Manual execution is also available through `workflow_dispatch`.

The **Code Checks** and **Unit and Integration Tests** jobs run independently. The **Build and Package** job starts only after both jobs have completed successfully. If either job fails, the build job is skipped.

After successful checks, the pipeline creates and uploads the `backend-package.tar.gz` artifact.

## 3. Continuous Integration (CI)

Continuous Integration is implemented using GitHub Actions. The workflow consists of three jobs: **Code Checks**, **Unit and Integration Tests**, and **Build and Package**. Each job runs on an Ubuntu runner with Node.js 22 and installs dependencies using `npm ci`.

### 3.1 Code Checks

The Code Checks job verifies code quality, formatting, and dependency security using the following commands:

| Command                            | Purpose                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `npm run lint -- --max-warnings 0` | Checks JavaScript code using ESLint and fails if errors or warnings are detected |
| `npm run format:check`             | Verifies code formatting using Prettier                                          |
| `npm audit --audit-level=high`     | Checks dependencies for known high- and critical-severity vulnerabilities        |

If any check fails, the job is marked as failed, preventing the dependent Build and Package job from starting.

### 3.2 Unit and Integration Testing

The Unit and Integration Tests job executes the automated backend tests using Vitest and Supertest.

The tests cover authentication, data preparation, EDA, forecasting services, and HTTP endpoints. They verify both successful operations and error handling.

The tests are executed using:

```bash
npm test
```

At the time of verification, **84 tests across 12 test files passed successfully**. The test results, including the number of passed and failed tests, are available in the GitHub Actions execution logs.

A failed test causes the job to fail and prevents the Build and Package job from running.

### 3.3 Build and Artifact Creation

The Build and Package job runs only after Code Checks and Unit and Integration Tests have completed successfully.

First, the job validates the JavaScript syntax of the backend entry point and application files using `node --check`.

Next, the application files are packaged into the following artifact:

**`backend-package.tar.gz`**

The archive contains the tracked backend source code, database models, migrations, seeders, configuration files, and npm dependency manifests. It excludes environment files containing secrets and the `node_modules` directory.

The artifact is uploaded to GitHub Actions using `actions/upload-artifact` and retained for seven days.

This provides a downloadable package of the verified backend source code. Production deployment is handled separately by Render, which retrieves the application directly from the GitHub repository.

## 4. Continuous Deployment (CD)

Continuous Deployment is implemented using Render, which hosts the backend application. The deployment process is connected to the GitHub repository and automatically updates the production application when changes are merged into the `main` branch and CI checks pass.

### 4.1 Deployment to Render

Render is configured to monitor the `main` branch of the `predictive-business-analytics-backend` repository. The **Auto-Deploy** setting is configured as **After CI Checks Pass**.

The deployment process consists of the following steps:

1. Changes are merged into the `main` branch.
2. GitHub Actions executes the CI pipeline.
3. After successful CI checks, Render starts the deployment.
4. Dependencies are installed using `npm ci`.
5. The backend application is started using `npm run start`.

If the required CI checks fail, automatic deployment is not initiated.

The production application is available at:

https://predictive-business-analytics-backend.onrender.com

### 4.2 Deployment Configuration and Health Checks

Render uses environment variables to configure the production application, including database connection settings, JWT authentication, and other application parameters.

The backend health check is configured with the following endpoint:

`GET /api/health`

Render uses this endpoint to check whether the application is responding successfully. The expected response is:

```json
{
    "status": "ok"
}
```

The endpoint was successfully verified after deployment.

Render also maintains deployment logs and history, allowing successful and failed deployment attempts to be reviewed. A failed deployment and a subsequent successful deployment were recorded during the implementation and verification of the forecasting API.

## 5. Environments and Artifacts

### 5.1 Development, Testing and Production Environments

The project uses three environments for development, automated testing, and production deployment.

| Environment  | Platform                           | Purpose                                                                        |
| ------------ | ---------------------------------- | ------------------------------------------------------------------------------ |
| Development  | Local workstation                  | Backend development, debugging, and manual testing                             |
| Testing (CI) | GitHub Actions, Ubuntu, Node.js 22 | Automated code checks, unit and integration testing, and application packaging |
| Production   | Render and Supabase PostgreSQL     | Hosting the backend API and storing application data                           |

In the development environment, the application is run locally using environment variables from `.env` files.

The testing environment is created automatically by GitHub Actions for each workflow execution. Dependencies are installed using `npm ci` to ensure consistent installation based on `package-lock.json`.

In production, Render hosts the backend application, while Supabase provides the PostgreSQL database. Production configuration and credentials are managed through Render environment variables.

### 5.2 Build Artifacts and Dependency Caching

The CI pipeline generates a compressed archive named `backend-package.tar.gz` during the Build and Package job.

The archive contains the tracked application files required for backend deployment, including source code, database models, migrations, seeders, configuration files, and npm dependency manifests. It does not contain `node_modules` or local `.env` files.

The archive is uploaded to GitHub Actions using `actions/upload-artifact` and retained for **seven days**.

To reduce repeated dependency downloads, GitHub Actions uses npm caching through `actions/setup-node`:

```yaml
with:
    node-version: "22"
    cache: npm
```

The cache helps speed up dependency installation in subsequent workflow runs, while `npm ci` ensures that dependencies are installed according to `package-lock.json`.

The generated archive is available as a downloadable CI artifact. Render performs production deployment separately using the source code from the GitHub `main` branch.

## 6. Quality, Error Handling and Security

### 6.1 Quality Gates and Failure Handling

The CI pipeline uses quality gates to prevent unverified code from proceeding to the packaging stage.

If ESLint, Prettier, dependency security checks, or automated tests fail, the corresponding GitHub Actions job is marked as failed. The Build and Package job depends on successful completion of both Code Checks and Unit and Integration Tests.

Failure handling was verified on December 2, 2026, through two CI executions:

- **Backend CI #5 — Failed:** An intentional code error was introduced to verify that the pipeline detects failures.
- **Backend CI #6 — Passed:** After removing the error, all pipeline jobs completed successfully.

GitHub Actions provides execution logs for each job, including test results and error messages. Render also provides deployment logs and uses the `/api/health` endpoint to check application availability.

### 6.2 Dependency Security Analysis

Dependency security analysis is performed automatically during the Code Checks job using:

```bash
npm audit --audit-level=high
```

This command checks npm dependencies for known security vulnerabilities. High- and critical-severity vulnerabilities cause the security check to fail.

During local verification, npm reported eight moderate-severity vulnerabilities. These do not exceed the configured failure threshold, but they remain subject to review.

### 6.3 Secrets Management

Sensitive information is managed through environment variables rather than being stored in the repository.

Production secrets, including database credentials and `JWT_SECRET`, are configured in **Render Environment**. Their values are hidden in the Render dashboard.

Local `.env` and `.env.production.local` files are excluded through `.gitignore`. The following command was used to verify that these files are not tracked by Git:

```bash
git ls-files .env .env.production.local
```

The command returned no files. The GitHub Actions workflow does not contain hardcoded passwords or authentication tokens.

## 7. Requirements Traceability Matrix

The following table maps the official CI/CD Minimum requirements to their implementation and verification evidence.

| Requirement                    | Implementation                                | Verification                                |
| ------------------------------ | --------------------------------------------- | ------------------------------------------- |
| **Documentation**              |                                               |                                             |
| Pipeline diagram               | Mermaid diagram in Section 2.1                | Review the CI/CD diagram                    |
| Tools and automation           | GitHub Actions and Render, Sections 1–4       | Review documentation and configuration      |
| Artifact description           | `backend-package.tar.gz`, Section 5.2         | GitHub Actions Artifacts                    |
| Environments                   | Development, Testing, Production, Section 5.1 | Environment descriptions                    |
| **CI/CD Architecture**         |                                               |                                             |
| Code checks                    | `ci.yml` → Code Checks job                    | GitHub Actions logs                         |
| Lint                           | ESLint with `--max-warnings 0`                | Run ESLint step                             |
| Format check                   | Prettier                                      | Run format-check step                       |
| Build                          | Syntax validation and application packaging   | Build and Package job                       |
| Unit tests                     | Vitest                                        | Test results: 84 passed                     |
| Integration tests              | Vitest and Supertest                          | HTTP integration test logs                  |
| Continuous Deployment          | Render Web Service                            | Production deployment history               |
| **CI/CD Implementation**       |                                               |                                             |
| Automatic execution            | `push`, `pull_request`, `workflow_dispatch`   | Workflow triggers in `ci.yml`               |
| Dependency caching             | `actions/setup-node`, `cache: npm`            | Workflow configuration                      |
| Artifact creation              | `git archive` and `actions/upload-artifact`   | Downloadable `backend-package` artifact     |
| Automated deployment           | Render, `main` branch                         | Auto-Deploy configuration and logs          |
| **Quality and Error Handling** |                                               |                                             |
| Failure on errors              | Failed jobs stop dependent packaging          | Failed CI #5 and successful CI #6           |
| Stage logs                     | GitHub Actions job logs                       | Code Checks, Tests, Build logs              |
| Test and linter reports        | Vitest and ESLint output                      | Successful CI execution                     |
| Deployment failure handling    | Render: After CI Checks Pass                  | Render settings and deployment history      |
| Application health check       | Render Health Check Path: `/api/health`       | Health check configuration and API response |
| **Security**                   |                                               |                                             |
| Secrets management             | Render Environment variables                  | Masked production configuration             |
| No secrets in repository       | `.gitignore`, untracked local `.env` files    | `git ls-files` verification                 |
| Static security analysis       | `npm audit --audit-level=high`                | Audit dependencies step                     |
| **Restrictions**               |                                               |                                             |
| No manual artifact uploads     | Automatic `actions/upload-artifact` step      | GitHub Actions logs                         |
| Multi-stage CI configuration   | Three separate GitHub Actions jobs            | `ci.yml`                                    |
| Automated testing              | Unit and integration test job                 | Vitest execution logs                       |
| Pipeline documentation         | `docs/ci/cicd_pipeline.md`                    | Sections 1–8                                |
| Automated deployment process   | Render Auto-Deploy                            | Deployment configuration                    |

## 8. CI/CD Execution Evidence

This section provides evidence of successful and failed pipeline executions, automated artifact creation, and production deployment.

### 8.1 Successful Pipeline Execution

The GitHub Actions workflow completed successfully, including all three jobs: Code Checks, Unit and Integration Tests, and Build and Package.

The test execution confirmed that all 84 backend tests passed across 12 test files. ESLint, Prettier, and dependency security checks also completed successfully.

![alt text](image.png)

![alt text](image-5.png)

_Figure 1. Successful execution of all three GitHub Actions jobs._

### 8.2 Failed Pipeline Execution and Recovery

![alt text](image-1.png)

![alt text](image-6.png)
_Figure 2. Failed CI execution followed by a successful run._

- **Backend CI #5:** Failed after detecting the intentional error.
- **Backend CI #6:** Passed after the error was corrected.

- **Frontend CI #8:** Failed after detecting the intentional error.
- **Frontend CI #9:** Passed after the error was corrected.

These executions demonstrate that the pipeline detects errors and allows successful execution after corrections.

### 8.3 Build Artifact

The Build and Package job automatically creates and uploads the backend artifact using `actions/upload-artifact`.

The artifact is available in the GitHub Actions execution summary under the name `backend-package` and contains the generated `backend-package.tar.gz` archive.

![alt text](image-2.png)

![alt text](image-7.png)

_Figure 3. Backend artifact generated and published by GitHub Actions._

### 8.4 Successful Production Deployment

Render automatically deploys the backend application from the `main` branch after the required CI checks pass.

During verification, an unsuccessful deployment was followed by a successful deployment of commit `ea9f8a9`. The production application was subsequently confirmed to be accessible.

![alt text](image-3.png)

_Figure 4. Render deployment history showing failed and successful deployments._

### 8.5 Deployment Health Check

Render is configured to verify application availability using the `/api/health` endpoint.

The deployed backend returned the expected response:

```json
{
    "status": "ok"
}
```

The production health endpoint is available at:

https://predictive-business-analytics-backend.onrender.com/api/health

![alt text](image-4.png)

_Figure 5. Production health check configuration in Render._

The GitHub repository, workflow configuration, execution history, and deployment evidence provide verification of the CI/CD Minimum requirements.
