# DevTrack API contract

Base URL: `/api/v1`. All requests and responses are JSON.
The frontend sends `credentials: 'include'`, so the auth cookie travels with every request.

## Response format

Success:

```json
{ "success": true, "data": { } }
```

Error:

```json
{ "success": false, "error": { "code": "UNAUTHORIZED", "message": "Invalid email or password", "details": [] } }
```

`details` is only present for `VALIDATION_ERROR`, and holds Zod issues. The frontend maps `details[].path[0]` to the matching form field.

## User object

Never includes the password or its hash.

```json
{
  "id": "665f1c...",
  "name": "Ritesh Kumar",
  "email": "ritesh@example.com",
  "createdAt": "2026-12-23T10:00:00.000Z",
  "updatedAt": "2026-12-23T10:00:00.000Z"
}
```

## Auth

Session: a JWT in an **httpOnly** cookie named `devtrack_token` (`sameSite: lax` in development; `sameSite: none` and `secure` in production; 7-day expiry).

### POST `/auth/register`

Body:

```json
{ "name": "Ritesh Kumar", "email": "ritesh@example.com", "password": "at-least-8-chars" }
```

| Field | Rules |
|---|---|
| name | required, trimmed, 2–50 characters |
| email | required, valid email, trimmed, stored lowercase, unique |
| password | required, 8–72 characters (72 is bcrypt's limit) |

| Status | Result |
|---|---|
| 201 | `{ "user": User }` and sets the cookie |
| 400 | `VALIDATION_ERROR` |
| 409 | `CONFLICT`: email already registered |

### POST `/auth/login`

Body:

```json
{ "email": "ritesh@example.com", "password": "..." }
```

| Status | Result |
|---|---|
| 200 | `{ "user": User }` and sets the cookie |
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED`, "Invalid email or password" (never say which one is wrong) |
| 429 | `TOO_MANY_REQUESTS`: more than 10 attempts in 15 minutes |

### POST `/auth/logout`

| Status | Result |
|---|---|
| 200 | `data: null`, clears the cookie. Works even when not logged in. |

### GET `/auth/me`

| Status | Result |
|---|---|
| 200 | `{ "user": User }` |
| 401 | `UNAUTHORIZED`: no cookie, or the token is invalid or expired |

The frontend treats 401 from `/auth/me` as "logged out", not as an error.
