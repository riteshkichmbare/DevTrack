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
{ "success": false, "error": { "code": "INVALID_CREDENTIALS", "message": "Invalid email or password", "details": [] } }
```

`details` is only present for `VALIDATION_ERROR`, and holds Zod issues. The frontend maps `details[].path[0]` to the matching form field.

## User object

Never includes the password or its hash.

```json
{
  "id": "665f1c...",
  "name": "Ritesh Kumar",
  "email": "ritesh@example.com",
  "avatarUrl": null,
  "createdAt": "2026-12-23T10:00:00.000Z"
}
```

## Auth

Session: a JWT in an **httpOnly** cookie named `devtrack_token` (`sameSite: lax` in development; `sameSite: none` + `secure` in production; 7-day expiry).

Email rules (register, login, forgot password): required, trimmed, stored lowercase, at most 254 characters, and a valid address with a domain ending (`name@example.com`; `name@example`, `a..b@x.com` and spaces are rejected).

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
| 401 | `INVALID_CREDENTIALS`, "Invalid email or password" (never say which one is wrong) |
| 429 | Too many attempts (rate limited) |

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

### POST `/auth/forgot-password`

Body: `{ "email": "ritesh@example.com" }`

Emails a reset link `CLIENT_URL/reset-password?token=<64 hex chars>`, valid for **1 hour** and usable **once**.
Without `SMTP_HOST` set on the server, the email is printed in the server console instead.

| Status | Result |
|---|---|
| 200 | `{ "message": "If an account exists for this email, ..." }`: the same answer whether or not the account exists |
| 400 | `VALIDATION_ERROR` |
| 429 | Too many attempts (rate limited) |

### POST `/auth/reset-password`

Body: `{ "token": "<from the link>", "password": "new-password" }` (password: 8–72 characters)

| Status | Result |
|---|---|
| 200 | `{ "message": "Your password has been reset. ..." }`. Logs out every existing session; the user then logs in. |
| 400 | `INVALID_RESET_TOKEN` (wrong, used or expired link) or `VALIDATION_ERROR` |

### GET `/auth/google` (browser navigation, not fetch)

Link the "Continue with Google" button here. The server redirects to Google, then Google redirects to
`GET /auth/google/callback`, which signs the user in (creating the account, or linking Google to an
existing account with the same verified email) and redirects to `CLIENT_URL/app`.

On failure it redirects to `CLIENT_URL/login?error=<code>`:

| `error` | Meaning |
|---|---|
| `google_cancelled` | The user closed or cancelled Google's screen |
| `google_failed` | Something went wrong (including a mismatched `state`) |
| `google_email_unverified` | The Google account's email is not verified |
| `google_not_configured` | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are not set on the server |

Users who signed up with Google have no password. They can set one with "Forgot password".

### PATCH `/auth/me` (proposed, Week 2)

Body: `{ "name": "New Name" }` (2–50 characters, trimmed).

| Status | Result |
|---|---|
| 200 | `{ "user": User }` |
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED` |

## Organizations (proposed, Week 2)

> Status: **proposed** by the frontend. Person A implements these; the frontend uses mock data (MSW) until they exist. Change this section if the backend differs.

All organization endpoints require login. A user who is not a member of an organization gets **404** (not 403), so the API never reveals that it exists.

### Organization object

```json
{
  "id": "6670ab...",
  "name": "Acme Engineering",
  "slug": "acme-engineering",
  "role": "owner",
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z"
}
```

`role` is the **current user's** role in that organization: `owner`, `admin`, `project_manager` or `developer`.

### Member object

```json
{
  "userId": "665f1c...",
  "name": "Shreya",
  "email": "shreya@example.com",
  "avatarUrl": null,
  "role": "admin",
  "joinedAt": "2026-12-28T10:00:00.000Z"
}
```

### POST `/organizations`

Body: `{ "name": "Acme Engineering" }` (2–60 characters, trimmed). The server creates a unique `slug` and makes the creator the **owner**.

| Status | Result |
|---|---|
| 201 | `{ "organization": Organization }` (role `owner`) |
| 400 | `VALIDATION_ERROR` |

### GET `/organizations`

The current user's organizations, oldest first.

| Status | Result |
|---|---|
| 200 | `{ "organizations": Organization[] }` |

### GET `/organizations/:orgId`

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 404 | `NOT_FOUND`: no such organization, or the user is not a member |

### PATCH `/organizations/:orgId`

Owner and Admin only. Body: `{ "name": "New name" }`.

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN`: member without permission |
| 404 | `NOT_FOUND` |

### GET `/organizations/:orgId/members`

Any member.

| Status | Result |
|---|---|
| 200 | `{ "members": Member[] }` |
| 404 | `NOT_FOUND` |
