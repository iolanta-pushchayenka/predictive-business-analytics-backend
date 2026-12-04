# Predictive Business Analytics Platform — Backend

This REST API provides user registration and login, sales dataset validation, exploratory data analysis (EDA), and sales forecasting. It uses Node.js, Express, PostgreSQL, Sequelize, and the shared `analytics-core` library.

## Run the backend locally

### 1. Install the prerequisites and dependencies

Install **Node.js 22** (the version used in CI), **Git**, and **PostgreSQL 17** with the `psql` command-line client. Start PostgreSQL and make sure `node`, `npm`, `git`, and `psql` are available in your terminal.

```bash
git clone https://github.com/iolanta-pushchayenka/predictive-business-analytics-backend.git
cd predictive-business-analytics-backend
npm ci
```

The lockfile pins `analytics-core` to a GitHub commit. If installation fails because Git cannot connect over SSH, retry over HTTPS. This example uses Bash or Git Bash.

```bash
GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_0=ssh://git@github.com/ npm ci
```

In PowerShell, use `npm.cmd` and `npx.cmd` if the execution policy blocks `npm.ps1` or `npx.ps1`.

### 2. Create the local PostgreSQL database and roles

Run these commands from the repository root using the PostgreSQL administrator account. The examples use the default local address and port and the administrator role `postgres`.

```bash
psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE diploma_analytics;"
psql -h 127.0.0.1 -p 5432 -U postgres -d diploma_analytics -v ON_ERROR_STOP=1 -f docs/database/database_role.sql
psql -h 127.0.0.1 -p 5432 -U postgres -d diploma_analytics
```

Inside the last `psql` session, set a password for each login role. The API connects as `backend_user`. Sequelize migrations connect as `migration_user` and switch to `db_admin`.

```text
\password backend_user
\password migration_user
\q
```

### 3. Configure the environment

Copy `.env.example` to `.env` in the repository root using `cp .env.example .env` in Bash or `Copy-Item .env.example .env` in PowerShell. Use the passwords from step 2 and add the JWT settings. Generate a secret with this command.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```dotenv
NODE_ENV=development
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=diploma_analytics
DB_USER=backend_user
DB_PASS="your_backend_user_password"
DB_MIGRATION_USER=migration_user
DB_MIGRATION_PASS="your_migration_user_password"
JWT_SECRET=your_generated_secret
```

The server requires a JWT secret of at least 32 characters. Keep `.env` local. If your frontend runs on a different origin, set `FRONTEND_URL` to its origin. The API already allows `http://localhost:5173` and `http://localhost:4173`.

### 4. Apply migrations and start the API

```bash
npx sequelize-cli db:migrate --config config/common.cjs --env development
npm start
```

Run `npm run dev` for automatic restarts during development. To inspect the migration status, run `npx sequelize-cli db:migrate:status --config config/common.cjs --env development`.

### 5. Check the API and make a first request

Open [the health endpoint](http://localhost:3000/api/health) and check for `{"status":"ok"}`. In [local Swagger UI](http://localhost:3000/api-docs), open `POST /api/auth/register` and select **Try it out**. Submit an email and a password of at least eight characters.

```json
{
  "email": "analyst@example.com",
  "password": "local-demo-password"
}
```

Log in with the same credentials using `POST /api/auth/login`. Paste the returned access token into Swagger UI using **Authorize**, then try `GET /api/auth/me` or one of the protected analysis endpoints. For request examples and response schemas, see the [API documentation](docs/api/README.md) and [OpenAPI specification](docs/api/openapi.yaml).

## Optional demo data and tests

After applying migrations, you can populate the local development database with synthetic records.

```bash
npx sequelize-cli db:seed:all --config config/common.cjs --env development
```

Run the unit and integration test suite with `npm test`.

## Database documentation

The PostgreSQL schema contains 13 application tables covering users and analysis history, dataset metadata, EDA, forecasting, and segmentation. It stores analysis results and dataset metadata.

| Document | Contents |
| --- | --- |
| [Data dictionary](docs/database/data_dictionary.md) | Columns, data types, keys, and constraints |
| [Database design](docs/database/database_design.md) | Data integrity, transactions, and normalization |
| [Logical schema](docs/database/ER_diagram_dimploma.drawio.png) | Tables and relationships |
| [PostgreSQL schema export](docs/database/diploma_schema.sql) | SQL representation of the schema |
| [Role setup](docs/database/database_role.sql) | Login roles and grants |
| [Migrations](migrations/) and [seeders](seeders/) | Schema changes and synthetic development data |
