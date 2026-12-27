# Authentication Guide

## 1. Overview

The Predictive Business Analytics API uses JSON Web Tokens (JWT) to authenticate users and protect access to restricted endpoints.

Users can register or log in to obtain an access token. The token must then be included in requests to protected resources.

The API uses the HTTP Bearer authentication scheme.

## 2. Authentication Endpoints

| Method | Endpoint             | Description                               | Authentication      |
| ------ | -------------------- | ----------------------------------------- | ------------------- |
| POST   | `/api/auth/register` | Create a user account and issue a JWT     | Not required        |
| POST   | `/api/auth/login`    | Verify user credentials and issue a JWT   | Not required        |
| GET    | `/api/auth/me`       | Retrieve the authenticated user's profile | Bearer JWT required |

Registration and login trim surrounding whitespace and convert the email address to lowercase before validation. The normalized address must be a valid email address of at most 255 characters. For example, `"  User@Example.com  "` becomes `"user@example.com"`.

See the [Integration Tutorial](integration-tutorial.md) for a complete step-by-step example.

## 3. JWT Access Tokens

After successful registration or login, the API returns a response containing a public user object and an access token.

Example:

```json
{
    "user": {
        "id": "b23ce7b8-5508-4ba5-a7da-069d937cdc5b",
        "email": "user@example.com"
    },
    "token": "<jwt_access_token>"
}
```

The token contains a user identifier in its subject claim and is digitally signed using HS256.

The default token lifetime is two hours, unless a different value is configured in the server environment.

JWTs allow the backend to verify the authenticity of a token without storing a separate server-side session for each authenticated user.

## 4. Accessing Protected Endpoints

Protected endpoints require an `Authorization` header:

```http
Authorization: Bearer <jwt_access_token>
```

Example:

```http
GET /api/auth/me HTTP/1.1
Host: localhost:3000
Authorization: Bearer <jwt_access_token>
```

For protected API requests, the backend verifies the HS256 signature and requires a numeric expiration time (`exp`) and a UUID-formatted user identifier (`sub`). The `/api/auth/me` endpoint also retrieves the user from PostgreSQL.

History requests use the same Bearer JWT. The server takes the owner ID from `sub`. The list includes only that user's analyses. A request for another user's analysis returns HTTP 404 (`Analysis not found`), just like an unknown analysis ID. The `sessionKey` groups calculations and grants no access rights.

If the token is valid and the user exists, the API returns:

**HTTP 200 OK**

```json
{
    "id": "b23ce7b8-5508-4ba5-a7da-069d937cdc5b",
    "email": "user@example.com"
}
```

## 5. Authentication Errors

The API returns HTTP `401 Unauthorized` when authentication cannot be completed.

| Error message                             | Meaning                                                      |
| ----------------------------------------- | ------------------------------------------------------------ |
| `Authentication token is required`        | The Authorization header or Bearer token is missing          |
| `Invalid authentication token`            | The verified token lacks a valid expiration or UUID subject |
| `Invalid or expired authentication token` | JWT verification failed or the token has expired             |
| `User no longer exists`                   | `/api/auth/me` could not find the user account               |

Example error response:

```json
{
    "error": "Invalid or expired authentication token"
}
```

Clients should handle `401` responses by requesting authentication again when necessary.

## 6. Password Security

User passwords are hashed using Argon2id before storage in PostgreSQL.

The API does not store plain-text passwords or return password hashes in successful authentication responses.

During login, the supplied password is verified against the stored hash.

Passwords must contain between 8 and 128 characters.

## 7. Rate Limiting

The registration and login endpoints share a rate limit of 20 requests per IP address within a 15-minute window.

If the limit is exceeded, the API returns:

**HTTP 429 Too Many Requests**

```text
Too many requests, please try again later.
```

The 429 response uses `text/html`. Check the status and content type before parsing the body as JSON. Respect the `Retry-After` header when provided.

Rate limiting helps reduce excessive authentication requests but does not replace other security measures.

## 8. Token Expiration and Session Limitations

JWT access tokens expire after their configured lifetime.

The current API does not provide dedicated endpoints for:

- Refreshing access tokens.
- Explicit logout or token revocation.
- Managing active user sessions.

When an access token expires, the client must authenticate again to obtain a new token.

## 9. Security Recommendations

API consumers should follow these practices:

- Use HTTPS when communicating with the deployed API.
- Never expose JWT access tokens in public repositories, logs, or screenshots.
- Avoid hardcoding access tokens or passwords in application source code.
- Handle invalid and expired tokens appropriately.
- Do not assume that Swagger UI displaying **Authorized** means the backend has already verified the token. Verification occurs when a protected request is executed.

## 10. Related Documentation

- [Getting Started](getting-started.md)
- [Integration Tutorial](integration-tutorial.md)
- [OpenAPI Specification](../openapi.yaml)
