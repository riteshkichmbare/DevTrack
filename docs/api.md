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
  "lastOrganizationId": "6660aa...",
  "createdAt": "2026-12-23T10:00:00.000Z",
  "updatedAt": "2026-12-23T10:00:00.000Z"
}
```

`lastOrganizationId` is the organization to open after login, or `null` if the user has none
(then show the create-organization onboarding page).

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

## Organizations

Every route below needs the auth cookie (otherwise `401`).

### Roles

Stored on the membership, so a user can be the owner of one organization and a member of another.

| Action | owner | admin | member |
|---|:-:|:-:|:-:|
| View the organization and its data | yes | yes | yes |
| Rename the organization | yes | yes | no (`403`) |
| Invite people and change roles (Week 3) | yes | yes | no |
| Delete the organization (later) | yes | no | no |

### Access rules

- Not a member, or the organization does not exist: **`404 NOT_FOUND`** (the same response, so outsiders cannot tell whether an organization exists).
- A member whose role is too low: **`403 FORBIDDEN`**.
- Anything organization-owned (projects, tasks...) lives under `/organizations/:orgId/...` and gets these checks automatically.

### Organization object

```json
{
  "id": "6660aa...",
  "name": "College Project",
  "slug": "college-project",
  "role": "owner",
  "createdBy": "665f1c...",
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z"
}
```

- `role` is the **current user's** role in this organization: `owner`, `admin` or `member`.
  > **Open question:** the frontend proposes `owner`, `admin`, `project_manager`, `developer`. Agree on one set before Week 3 invitations; until then only `owner` occurs.
- `slug` is for frontend URLs (`/app/college-project`). It is unique, set once from the name and never changes, even on rename. A taken name gets a suffix (`college-project-x7k2`).

### POST `/organizations`

Body: `{ "name": "College Project" }` (trimmed, 2–60 characters)

The creator becomes the **owner**, and it becomes their `lastOrganizationId`.

| Status | Result |
|---|---|
| 201 | `{ "organization": Organization }` |
| 400 | `VALIDATION_ERROR` |

### GET `/organizations`

| Status | Result |
|---|---|
| 200 | `{ "organizations": Organization[] }`: only the user's own, oldest first, each with their `role`. Empty for a new user. |

### GET `/organizations/:orgId` (members)

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 404 | `NOT_FOUND` |

### PATCH `/organizations/:orgId` (admin or owner)

Body: `{ "name": "New Name" }`. The slug stays the same.

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN`: members cannot rename |
| 404 | `NOT_FOUND` |

### POST `/organizations/:orgId/switch` (members)

Remembers this organization as the one to open after login (`lastOrganizationId` in `/auth/me`).
Call it when the user picks an organization in the switcher.

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 404 | `NOT_FOUND` |

### Frontend flow after login

1. `GET /auth/me`. If `lastOrganizationId` is set, open that organization.
2. Otherwise `GET /organizations`. If it is empty, show the create-organization page; if not, open the first one and call `/switch`.

## Proposed by the frontend, not built yet

The frontend (Week 2, Person B) already calls these; the backend does not have them yet.

### PATCH `/auth/me`

Body: `{ "name": "New Name" }` (2–50 characters, trimmed). Used by the profile settings page.

| Status | Result |
|---|---|
| 200 | `{ "user": User }` |
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED` |

### GET `/organizations/:orgId/members` (any member)

| Status | Result |
|---|---|
| 200 | `{ "members": Member[] }` |
| 404 | `NOT_FOUND` |

Member object:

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
