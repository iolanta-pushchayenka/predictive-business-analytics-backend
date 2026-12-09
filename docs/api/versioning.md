# API Versioning Strategy

## 1. Overview

The Predictive Business Analytics API uses versioning to track changes to its API contract and maintain clear documentation for developers.

The API specification is maintained using OpenAPI 3.1.0.

The current documented API version is **1.1.1**. See [the December 9, 2026 release notes](CHANGELOG.md#111--2026-12-09) for the documentation and contract corrections in this release.

## 2. Version Numbering

API contract versions follow the Semantic Versioning format:

`MAJOR.MINOR.PATCH`

| Version component | Description                                                           |
| ----------------- | --------------------------------------------------------------------- |
| MAJOR             | Breaking changes that require existing API clients to be updated      |
| MINOR             | Backward-compatible additions, such as new endpoints                  |
| PATCH             | Backward-compatible corrections or clarifications to the API contract |

Examples:

- `1.0.0 → 1.1.0`: A new endpoint is added without affecting existing operations.
- `1.1.0 → 1.1.1`: A backward-compatible API contract correction is introduced.
- `1.1.1 → 2.0.0`: An existing endpoint is changed in a way that breaks compatibility.

Documentation-only changes that do not modify the API contract do not necessarily require a version increment.

## 3. Current API Version

The current version is specified in `docs/api/openapi.yaml`:

```yaml
info:
    version: 1.1.1
```

The API currently uses the `/api` route prefix.

For example:

`POST /api/auth/login`

The API does not currently use URL-based versioning such as `/api/v1`.

The OpenAPI version number identifies the documented API contract; it does not automatically modify the application routes.

## 4. Backward Compatibility

Whenever possible, new functionality should be introduced without breaking existing API clients.

Backward-compatible changes may include:

- Adding new endpoints.
- Adding optional request parameters.
- Adding optional response fields where existing clients can safely ignore them.

Potential breaking changes include:

- Removing or renaming existing endpoints.
- Removing required response fields.
- Changing the meaning or data type of existing fields.
- Introducing new mandatory request parameters.

Breaking changes should be explicitly documented before release.

## 5. Documentation Maintenance

Whenever an API endpoint is introduced or modified:

1. Update `docs/api/openapi.yaml`.
2. Review whether the change affects backward compatibility.
3. Update the API contract version when appropriate.
4. Record significant API changes in `CHANGELOG.md`.
5. Validate the specification using Redocly CLI.
6. Test the affected endpoints.
7. Update related developer guides when necessary.

This process helps keep the published documentation aligned with the implemented API.

## 6. Future Changes

Future API development will introduce Analysis History for server-side calculations.

If these additions are backward-compatible, they can be released under a new minor version.

A new major version would be considered if future changes require existing API clients to modify their integration.

The project does not currently provide multiple concurrently supported API versions or a formal API deprecation policy.
