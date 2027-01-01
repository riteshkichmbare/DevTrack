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

Password rules (register, reset and change password): 8–72 characters (72 is bcrypt's limit), at least one letter and one number, and not the account's own email (any letter case). Logging in checks none of these, so older passwords keep working.

Email rules (register, login, forgot password): required, trimmed, stored lowercase, at most 254 characters, and a valid address with a domain ending (`name@example.com`; `name@example`, `a..b@x.com` and spaces are rejected).

### POST `/auth/register`

Body:

```json
{
  "firstName": "Ritesh",
  "lastName": "Kumar",
  "organizationName": "Acme Labs",
  "email": "ritesh@example.com",
  "password": "Secret123"
}
```

| Field | Rules |
|---|---|
| firstName, lastName | required (unless `name` is sent), trimmed, 1–30 characters each, at most 50 together. Saved as one `name`: "Ritesh Kumar". |
| organizationName | optional, trimmed, 2–60 characters. When sent, that organization is created with the new user as `owner` and becomes their current organization (`lastOrganizationId`), so `/app` opens it straight away. Leave it out when the person is joining through an invitation. |
| name | still accepted instead of firstName + lastName (scripts, older clients): 2–50 characters |
| email | required, valid email, trimmed, stored lowercase, unique |
| password | required, see the password rules above |

Errors on firstName, lastName or organizationName come back in `details` under those field names.
If the organization cannot be created, the account is not kept either (the request fails and can be retried).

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
| 200 | `{ "user": User }`, plus `hasPassword` (`false` when the account only signs in with Google) |
| 401 | `UNAUTHORIZED`: no cookie, or the token is invalid or expired |

The frontend treats 401 from `/auth/me` as "logged out", not as an error.

### PATCH `/auth/me`

Updates the logged-in user's own profile. Body: `{ "name": "New Name" }` (2–50 characters, trimmed).
Other fields (email, password...) are ignored here.

| Status | Result |
|---|---|
| 200 | `{ "user": User }` |
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED` |

### DELETE `/auth/me`

Permanently deletes the logged-in user's account. Body:

```json
{ "email": "shreya@example.com", "password": "Secret123" }
```

- `email` must be the account's own email (typed as confirmation, any letter case).
- `password` is required when the account has one; accounts created with Google that never set a
  password send only `email`.
- Wrong email or password: 400 `VALIDATION_ERROR` with `details: [{ path: ["email" | "password"], message }]`.
- Only owner of an organization that still has other members: 409 `OWNS_ORGANIZATIONS`,
  `details: { organizations: [{ id, name }] }`. Nothing is deleted; make someone else an owner first.
- Organizations where the user is the only member are deleted with all their projects, tasks,
  comments and invitations.
- In every other organization the user leaves (same as leaving it): removed from projects and as
  lead, tasks unassigned. Their comments stay and show the author as "Former member".
- Success: 200 `data: null`, and the auth cookie is cleared. Rate limited like login.

### POST `/auth/change-password`

A logged-in user changes their password. Body:

```json
{ "currentPassword": "Secret123", "newPassword": "NewSecret456" }
```

- `currentPassword` is checked first: wrong gives 400 `VALIDATION_ERROR` with `details: [{ path: ["currentPassword"], message: "Incorrect password" }]`.
- `newPassword` follows the password rules and must differ from `currentPassword` (errors on `path: ["newPassword"]`).
- Accounts with no password (Google only): 400 `NO_PASSWORD`. They set one with forgot password instead.
- Success: 200 `{ "message": ... }`. Every other session is logged out; this one gets a fresh cookie and stays logged in. A "your password was changed" email is sent, and any unused reset link stops working.
- Rate limited like login (429 `TOO_MANY_REQUESTS`).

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

Body: `{ "token": "<from the link>", "password": "NewSecret456" }` (password: see the password rules above)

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

Stored on the membership, so a user can be the owner of one organization and a developer in another.
From most to least powerful: `owner` > `admin` > `project_manager` > `developer`.

| Action | owner | admin | project_manager | developer |
|---|:-:|:-:|:-:|:-:|
| View the organization, its members and its data | yes | yes | yes | yes |
| Rename the organization | yes | yes | no (`403`) | no (`403`) |
| Invite people, change roles, remove members | yes | yes (not owners) | no (`403`) | no (`403`) |
| Make someone an owner, change or remove an owner | yes | no (`403`) | no | no |
| Leave the organization | yes (if not the last owner) | yes | yes | yes |
| Delete the organization (later) | yes | no | no | no |

Project permissions are in the Projects section below. Task permissions are decided with tasks (Week 4).

### Access rules

- Not a member, or the organization does not exist: **`404 NOT_FOUND`** (the same response, so outsiders cannot tell whether an organization exists).
- A member whose role is too low: **`403 FORBIDDEN`**, e.g. "Only owners and admins can do this".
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

- `role` is the **current user's** role in this organization.
- `slug` is unique, set once from the name and never changes, even on rename. A taken name gets a suffix (`college-project-x7k2`).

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

### GET `/organizations/:orgId` (any member)

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 404 | `NOT_FOUND` |

### PATCH `/organizations/:orgId` (owner or admin)

Body: `{ "name": "New Name" }`. The slug stays the same.

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN`: project managers and developers cannot rename |
| 404 | `NOT_FOUND` |

### GET `/organizations/:orgId/members` (any member)

Everyone in the organization, oldest member first. Only public profile fields.

| Status | Result |
|---|---|
| 200 | `{ "members": Member[] }` |
| 404 | `NOT_FOUND` |

### PATCH `/organizations/:orgId/members/:userId` (owner or admin)

Body: `{ "role": "owner" | "admin" | "project_manager" | "developer" }`

- Only an **owner** can make someone an owner, or change an owner's role.
- The organization always keeps **at least one owner**: the last owner cannot be demoted, not even by themself.

| Status | Result |
|---|---|
| 200 | `{ "member": Member }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN`: role too low, or an admin touching owners |
| 404 | `NOT_FOUND`: no such member in this organization |
| 409 | `LAST_OWNER` |

### DELETE `/organizations/:orgId/members/:userId`

Removes a member (owner or admin), or **leaves** the organization when `:userId` is the current user (any role).
Admins cannot remove owners. The last owner can neither be removed nor leave (`409 LAST_OWNER`).
If the removed user's `lastOrganizationId` was this organization, it is cleared.

| Status | Result |
|---|---|
| 200 | `{ "userId": "665f1c..." }` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `LAST_OWNER` |

### POST `/organizations/:orgId/switch` (any member)

Remembers this organization as the one to open after login (`lastOrganizationId` in `/auth/me`),
so it follows the user across browsers and devices. Call it when the user picks an organization in the switcher.

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 404 | `NOT_FOUND` |

### Frontend flow after login

1. `GET /auth/me`. If `lastOrganizationId` is set, open that organization.
2. Otherwise `GET /organizations`. If it is empty, show the create-organization page; if not, open the first one and call `/switch`.

## Invitations

Owners and admins invite people by email. The email holds a link `CLIENT_URL/invite/:token`; only a
SHA-256 hash of the token is stored. Links expire after **7 days**. Without `SMTP_HOST`, the email
(with the link) is printed in the backend console.

### Invitation object (owners and admins)

```json
{
  "id": "6670bb...",
  "email": "new.person@example.com",
  "role": "developer",
  "status": "pending",
  "invitedBy": { "id": "665f1c...", "name": "Shreya" },
  "expiresAt": "2027-01-04T10:00:00.000Z",
  "createdAt": "2026-12-28T10:00:00.000Z"
}
```

`role` is `admin`, `project_manager` or `developer` (owners are made by changing a member's role).

### POST `/organizations/:orgId/invitations` (owner or admin)

Body: `{ "email": "new.person@example.com", "role": "developer" }`. Sending again to the same
email replaces the earlier pending invitation (its link stops working). Limited to 30 per hour per user.

| Status | Result |
|---|---|
| 201 | `{ "invitation": Invitation }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN` |
| 409 | `ALREADY_MEMBER` |
| 429 | `TOO_MANY_REQUESTS` |

### GET `/organizations/:orgId/invitations` (owner or admin)

| Status | Result |
|---|---|
| 200 | `{ "invitations": Invitation[] }`: pending only, newest first (may include expired ones: check `expiresAt`) |

### DELETE `/organizations/:orgId/invitations/:invitationId` (owner or admin)

Revokes a pending invitation; its link stops working.

| Status | Result |
|---|---|
| 200 | `{ "invitation": { "id": "...", "status": "revoked" } }` |
| 404 | `NOT_FOUND`: unknown, not in this organization, or no longer pending |

### GET `/invitations/:token` (no login needed)

What the invitation page shows.

```json
{
  "invitation": {
    "email": "new.person@example.com",
    "role": "developer",
    "expiresAt": "2027-01-04T10:00:00.000Z",
    "organization": { "id": "6660aa...", "name": "College Project" },
    "invitedBy": { "name": "Shreya" }
  }
}
```

| Status | Code | Meaning |
|---|---|---|
| 404 | `INVITATION_NOT_FOUND` | The link is wrong |
| 410 | `INVITATION_EXPIRED` | Older than 7 days |
| 410 | `INVITATION_REVOKED` | Cancelled, or replaced by a newer invitation |
| 410 | `INVITATION_USED` | Already accepted or declined |

### POST `/invitations/:token/accept` (logged in)

The logged-in user's email must be the invited email. Joins with the invited role (an existing member
keeps their role), and the organization becomes their `lastOrganizationId`.

| Status | Result |
|---|---|
| 200 | `{ "organization": Organization }` |
| 401 | `UNAUTHORIZED` |
| 403 | `EMAIL_MISMATCH` |
| 404 / 410 | As for `GET /invitations/:token` |

### POST `/invitations/:token/decline` (logged in)

Same checks as accept.

| Status | Result |
|---|---|
| 200 | `{ "invitation": { "status": "declined" } }` |

## Projects

All project routes live under `/organizations/:orgId/projects` and get the organization access rules above
(outsiders get `404`). A project from another organization is also `404`, even with a valid id.

### Who can do what

| Action | Owner | Admin | Project manager | Developer |
|---|---|---|---|---|
| See every project in the organization | yes | yes | yes | yes |
| Create a project | yes | yes | yes | no |
| Edit, archive, restore, manage members | yes | yes | only as the project's **lead** | no |
| Delete a project (archived only) | yes | yes | no | no |

"Manage" = admin or higher, **or** a project manager who is the project's lead. The project object's
`canManage` tells the UI whether to show edit controls for the current user.

### Rules

- **Key**: 2–6 characters, `A-Z` and `0-9`, starts with a letter (e.g. `WEB`, `DM2`). Suggested from the name,
  editable at creation, then **fixed forever** (task ids like `WEB-12` depend on it). Unique per organization;
  two organizations can both have `WEB`.
- The creator and the lead are always members. Setting a new lead also adds them as a member.
  Removing the lead from the members clears the lead.
- Only members of the organization can be a project's lead or member (otherwise `400`).
- An **archived** project is read-only: edits and member changes return `409 PROJECT_ARCHIVED`. Restore it first.
- Deleting is two deliberate steps: archive, then delete. Deleting an active project returns `409 PROJECT_NOT_ARCHIVED`.

### Project object

```json
{
  "id": "6670bb...",
  "organizationId": "6660aa...",
  "name": "Website",
  "key": "WEB",
  "description": "Public landing page",
  "status": "active",
  "archivedAt": null,
  "lead": { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null },
  "members": [
    { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null, "addedAt": "2026-12-28T10:00:00.000Z" }
  ],
  "memberCount": 1,
  "createdBy": "665f1c...",
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z",
  "canManage": true,
  "canEditTasks": true
}
```

`status` is `"active"` or `"archived"`. `lead` is `null` when there is none.
`canEditTasks`: the current user may create, edit and move tasks and comment (project members and managers).

### GET `/organizations/:orgId/projects` (any member)

Query: `status=active|archived` (default `active`), `mine=true` (only projects the user is a member of).
Active projects are sorted by name A–Z; archived ones newest-archived first.

| Status | Result |
|---|---|
| 200 | `{ "projects": Project[] }` |
| 400 | `VALIDATION_ERROR` |

### GET `/organizations/:orgId/projects/key-suggestion?name=...` (project manager or higher)

A free key for the "New project" form, e.g. `Website` → `WEB`, or `WEB2` if `WEB` is taken.

| Status | Result |
|---|---|
| 200 | `{ "key": "WEB" }` |

### POST `/organizations/:orgId/projects` (project manager or higher)

Body: `{ "name": "Website", "key"?: "WEB", "description"?: "...", "leadId"?: "665f1c...", "memberIds"?: ["..."] }`

Name 2–80 characters, description up to 2000. Without `key` a free one is picked automatically.
Any `organization` field in the body is ignored; the organization always comes from the URL.

| Status | Result |
|---|---|
| 201 | `{ "project": Project }` |
| 400 | `VALIDATION_ERROR`, or a lead/member who is not in the organization |
| 403 | `FORBIDDEN`: developers |
| 409 | `CONFLICT`: the chosen key is already used in this organization |

### GET `/organizations/:orgId/projects/:projectId` (any member)

| Status | Result |
|---|---|
| 200 | `{ "project": Project }` |
| 404 | `NOT_FOUND` |

### PATCH `/organizations/:orgId/projects/:projectId` (manager, active only)

Body: any of `{ "name", "description", "leadId" }`. `"leadId": null` removes the lead. Sending `key` is refused.

| Status | Result |
|---|---|
| 200 | `{ "project": Project }` |
| 400 | `VALIDATION_ERROR`: empty body, a `key`, or a lead outside the organization |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### POST `/organizations/:orgId/projects/:projectId/archive` and `/restore` (manager)

No body. Doing it twice is harmless.

| Status | Result |
|---|---|
| 200 | `{ "project": Project }` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |

### DELETE `/organizations/:orgId/projects/:projectId` (owner or admin, archived only)

| Status | Result |
|---|---|
| 200 | `null` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_NOT_ARCHIVED` |

### POST `/organizations/:orgId/projects/:projectId/members` (manager, active only)

Body: `{ "userId": "665f1c..." }`. Adding someone who is already a member is harmless.

| Status | Result |
|---|---|
| 200 | `{ "project": Project }` |
| 400 | `VALIDATION_ERROR`, or the user is not in the organization |
| 403 | `FORBIDDEN` |
| 409 | `PROJECT_ARCHIVED` |

### DELETE `/organizations/:orgId/projects/:projectId/members/:userId` (manager, active only)

Also clears the lead if it was this user.

| Status | Result |
|---|---|
| 200 | `{ "project": Project }` |
| 400 | `VALIDATION_ERROR`: malformed `userId` |
| 403 | `FORBIDDEN` |
| 409 | `PROJECT_ARCHIVED` |

### Removing someone from the organization

When a member is removed or leaves (`DELETE /organizations/:orgId/members/:userId`), they are also taken off
every project in that organization, cleared as lead and unassigned from its tasks
(`removeUserFromOrganizationProjects` in `backend/src/utils/projectMembership.ts`), so nothing points at
someone who left. Removing someone from one project unassigns their tasks in that project.

## Tasks

> Agreed contract: Person B's proposal, implemented by the backend (plus a few extras marked *extra*).
> The board can now run against the real API with `VITE_ENABLE_MOCKS` off.

Creating and listing happen under the project; everything about **one** task uses its id under the organization.
Both get the organization access rules (outsiders and other organizations get `404`).

### Statuses, priorities and order

- `status`: `backlog`, `todo`, `in_progress`, `in_review`, `completed`, `blocked` (the six board columns, in order).
  "Open" means every status except `completed`.
- `priority`: `low`, `medium` (default), `high`, `urgent`.
- `position`: a number that orders tasks **inside one column** (smaller = higher up).
  - A new task goes to the bottom: `(largest position in that column) + 1000`, or `1000` if empty.
  - Moving a task: the client sends the new `status` and a `position` **between its new neighbours**
    (the midpoint; `after / 2` at the top; `before + 1000` at the bottom). Only the moved task changes.
  - If the new position is closer than `0.001` to a neighbour, the server renumbers that column
    (1000, 2000, …) and returns the moved task's new position: **refetch the board** after a move.
  - Changing `status` **without** `position` puts the task at the bottom of the new column.
- `key`: `<project key>-<number>`, e.g. `WEB-12`. Numbers count up per project, start at 1 and are **never reused**
  (given out atomically, so tasks created at the same moment never share a number).
- `dueDate`: a real calendar day `"YYYY-MM-DD"` in the years 2000–2100, or `null`. **Overdue** = `dueDate` before today and status not `completed`.
- `labels`: up to 10 free-text strings, each 1–30 characters, trimmed; duplicates (ignoring case) are dropped.
- `completedAt` is set when the status becomes `completed` and cleared when it leaves it.
  `statusChangedAt` (*extra*) records every status change (for Month 3 rules).

### Who can do what

| Action | Who |
|---|---|
| See tasks and comments | any member of the organization |
| Create, edit, move tasks; comment | project members, plus owners, admins and the project lead (`project.canEditTasks`) |
| Delete a task | its creator, owners, admins, the project lead (`task.canDelete`) |
| Edit a comment (*extra*) | its author only |
| Delete a comment (*extra*) | its author, owners, admins, the project lead |
| Anything that changes an **archived** project's tasks | nobody: `409 PROJECT_ARCHIVED` |

When someone leaves the project or the organization, their tasks become unassigned.
Deleting a project deletes its tasks and comments.

### Task object

```json
{
  "id": "6680cc...",
  "projectId": "6670bb...",
  "organizationId": "6660aa...",
  "key": "WEB-12",
  "number": 12,
  "title": "Build the pricing section",
  "description": "",
  "status": "in_progress",
  "priority": "high",
  "position": 3000,
  "assignee": { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null },
  "dueDate": "2027-01-05",
  "labels": ["frontend", "design"],
  "createdBy": { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null },
  "commentCount": 2,
  "completedAt": null,
  "statusChangedAt": "2026-12-28T10:00:00.000Z",
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z",
  "canDelete": true
}
```

`assignee` must be a member of the project (otherwise `400`); `null` when unassigned.

### Comment object

```json
{
  "id": "6690dd...",
  "taskId": "6680cc...",
  "author": { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null },
  "body": "Started on this today.",
  "editedAt": null,
  "createdAt": "2026-12-28T11:00:00.000Z",
  "updatedAt": "2026-12-28T11:00:00.000Z",
  "canEdit": true,
  "canDelete": true
}
```

### GET `/organizations/:orgId/projects/:projectId/tasks` (any member)

Every task of the project, **not paginated** (the board needs them all), sorted by `status` (board order) then `position`.

Optional filters (*extra*): `status`, `priority`, `assignee` (`me`, `none` or a user id), `label` (ignoring case),
`q` (searches the title; `12` or `WEB-12` also finds that task).

| Status | Result |
|---|---|
| 200 | `{ "tasks": Task[] }` |
| 400 | `VALIDATION_ERROR` (a bad filter) |
| 404 | `NOT_FOUND` |

### POST `/organizations/:orgId/projects/:projectId/tasks`

Body: `{ "title": "...", "status"?: "todo", "description"?: "", "priority"?: "medium", "assigneeId"?: "...", "dueDate"?: "2027-01-05", "labels"?: [] }`

Title 1–200 characters, description up to 10 000. Default status `todo`. The server assigns `key`, `number` and `position`.
Any `organization` or `project` field in the body is ignored.

| Status | Result |
|---|---|
| 201 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR`, or an assignee who is not a project member |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### GET `/organizations/:orgId/tasks/:taskId` (any member)

| Status | Result |
|---|---|
| 200 | `{ "task": Task, "comments": Comment[] }` (comments oldest first) |
| 404 | `NOT_FOUND` |

### PATCH `/organizations/:orgId/tasks/:taskId`

Body: any of `title`, `description`, `status`, `position` (a number above 0), `priority`, `assigneeId` (`null` unassigns),
`dueDate` (`null` clears), `labels` (replaces them).

| Status | Result |
|---|---|
| 200 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR` (including an empty body), or an assignee who is not a project member |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### DELETE `/organizations/:orgId/tasks/:taskId`

Deletes the task and its comments.

| Status | Result |
|---|---|
| 200 | `null` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### POST `/organizations/:orgId/tasks/:taskId/comments`

Body: `{ "body": "..." }` (1–5000 characters after trimming).

| Status | Result |
|---|---|
| 201 | `{ "comment": Comment }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### GET `/organizations/:orgId/tasks/summary` (any member)

Numbers for the dashboard cards, over the organization's **active** projects. "This week" starts on Monday 00:00 UTC.

```json
{
  "summary": {
    "open": 14,
    "overdue": 3,
    "assignedToMe": 5,
    "completedThisWeek": 7,
    "byProject": [
      { "projectId": "6670bb...", "name": "Website", "key": "WEB", "open": 9, "overdue": 2, "assignedToMe": 3, "completedThisWeek": 4 }
    ]
  }
}
```

`assignedToMe` counts **open** tasks only. `byProject` lists every active project (also those without tasks),
sorted by name, so each card can link to the right board. "Today" for overdue is the UTC day.


### GET `/organizations/:orgId/tasks/insights` (any member)

The numbers behind the dashboard charts. Optional `?projectId=` narrows them to one project of this
organization (archived projects allowed; 404 if not in this organization). Without it: every
active project. Days are UTC.

```json
{
  "insights": {
    "byStatus": { "backlog": 1, "todo": 3, "in_progress": 2, "in_review": 0, "completed": 5, "blocked": 1 },
    "openByPriority": { "low": 1, "medium": 3, "high": 2, "urgent": 1 },
    "projectCompletion": [{ "projectId": "...", "name": "Website", "key": "WEB", "total": 8, "completed": 5 }],
    "completedByDay": [{ "date": "2026-12-17", "count": 0 }, "... 14 days, oldest first, today last"],
    "workload": [{ "userId": "...", "name": "Priya Mehta", "avatarUrl": null, "open": 4 }],
    "unassignedOpen": 2
  }
}
```

- `openByPriority` and `workload` count open tasks only (not completed).
- `workload` is the 8 people with the most open tasks; people who left show as "Former member". `workloadPeople` is how many people have open tasks in all.
### Extras

| Endpoint | Who | Result |
|---|---|---|
| GET `/organizations/:orgId/tasks/by-key/:taskKey` (e.g. `WEB-12`, case ignored) | any member | `200 { "task": Task, "project": { "id", "key", "name", "status" } }` or `404`. For links, search and GitHub commit messages (Month 2). |
| POST `/organizations/:orgId/tasks/:taskId/move` `{ "status", "beforeId"?, "afterId"? }` | project members and managers | `200 { "task": Task }`. Like a PATCH drag, but the server computes the position from the task just above (`beforeId`) and/or below (`afterId`). |
| GET `/organizations/:orgId/tasks/:taskId/comments?limit=50&cursor=...` | any member | `200 { "comments": Comment[], "nextCursor": string \| null }`, oldest first, in pages (limit 1–100). |
| PATCH `/organizations/:orgId/tasks/:taskId/comments/:commentId` `{ "body" }` | the author | `200 { "comment": Comment }`, sets `editedAt`. |
| DELETE `/organizations/:orgId/tasks/:taskId/comments/:commentId` | the author or a manager | `200 null`; `commentCount` goes down. |

## GitHub

DevTrack connects to GitHub through a **GitHub App** (read-only permissions: Contents, Metadata, Pull requests). GitHub sends repository activity to the webhook below; DevTrack stores it and links it to tasks whose key (`WEB-12`) appears in a commit message, pull request title, pull request description or branch name. Keys are matched case-insensitively (`web-12-navbar` counts) and only against the projects of the organization the installation is connected to.

### Webhook

| Endpoint | Who | Notes |
|---|---|---|
| POST `/webhooks/github` | GitHub only | Not JSON-parsed by Express: the raw body is checked against the `X-Hub-Signature-256` header with `GITHUB_WEBHOOK_SECRET`. Not rate limited. |

Responses:

| Status | When |
|---|---|
| `200 { "status": "processed", "details"? }` | Handled. `details` has e.g. `{ "commits": 2, "linkedTasks": ["WEB-1"] }`. |
| `200 { "status": "ignored", "reason" }` | Valid but not used: unknown event, branch deletion, installation not connected to an organization. |
| `200 { "status": "duplicate" }` | This `X-GitHub-Delivery` id was already handled. Each delivery is processed once (ids are kept 30 days in `webhookreceipts`). |
| `400 VALIDATION_ERROR` / `BAD_REQUEST` | Missing headers, invalid JSON, or a payload without the fields DevTrack needs. The delivery is marked failed and can be redelivered. |
| `401 INVALID_SIGNATURE` | Missing or wrong signature. Nothing is stored. |
| `503 WEBHOOK_NOT_CONFIGURED` | The server has no `GITHUB_WEBHOOK_SECRET`. |

Events handled:

| Event | Effect |
|---|---|
| `ping` | Answers `pong`. |
| `installation` | `created` / `unsuspend` / `new_permissions_accepted`: stores the installation (account, `organization: null`) and its repositories. `suspend`, `deleted`: status changes; deleted marks its repositories removed. |
| `installation_repositories` | Adds repositories / marks removed ones (`removedAt`). |
| `push` | Stores each commit once per repository (sha, message, author name and GitHub login, branch; **no author email**) and links mentioned tasks. |
| `pull_request` | Stores the pull request's latest state (open / closed / merged, draft, branches). An event older than the stored copy (GitHub's `updated_at`) does not overwrite it. Links mentioned tasks. |
| `pull_request_review` | Keeps each reviewer's latest approve / request-changes review. `reviewDecision`: `changes_requested` if anyone requests changes, else `approved` if anyone approved, else `none`. Comment-only reviews change nothing; a dismissed review is removed. |

An installation is ignored until it is **connected** to a DevTrack organization, with the "Connect GitHub" flow below. In development you can also connect one directly with `npm run github:connect -- <installationId> <organization-slug> [--seed]` (run without arguments to list both).

Links are only added, never removed: editing a key out of a pull request title keeps the existing link.

### Connect GitHub

GitHub App settings this needs: **Request user authorization (OAuth) during installation** turned on, a client secret, and the **Callback URL** set to `<frontend origin>/api/v1/github/callback` in development (through the Vite proxy, so the login cookie is sent; e.g. `http://localhost:5173/api/v1/github/callback`) or the backend's URL in production. Server settings: `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_PRIVATE_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`.

| Endpoint | Who | Response |
|---|---|---|
| POST `/organizations/:orgId/github/install` | owner, admin | `200 { "url" }`: send the browser there. The URL carries a signed `state` (organization, user; 15 minutes), also kept in a 15-minute httpOnly cookie because GitHub can come back without it when the app is already installed. `503 GITHUB_NOT_CONFIGURED` without the settings above. |
| GET `/github/callback` | the browser, sent by GitHub | Redirects to the frontend (see below). |
| GET `/organizations/:orgId/github` | any member | `200 { "configured", "installations": [{ "installationId", "account": { "id", "login", "type" } \| null, "status", "repositorySelection", "connectedAt" }], "repositories": [{ "id", "installationId", "name", "fullName", "private", "htmlUrl", "defaultBranch" }] }` |
| DELETE `/organizations/:orgId/github/installations/:installationId` | owner, admin | `200 { "disconnected": true }`. New activity is ignored from then on; saved commits, pull requests and task links stay. `404` if this organization doesn't have that installation. The app stays installed on GitHub. |

The callback never trusts the `installation_id` in the address on its own. It checks the state, that the same user is still logged in and still an owner or admin, then swaps GitHub's one-time `code` for the user's token and asks GitHub (`GET /user/installations`) whether that user can access the installation. The user token is not stored. An installation connected to another organization is refused (unless it was uninstalled).

Where the callback sends the browser:

| Redirect | When |
|---|---|
| `/app/o/<orgId>/settings?github=connected` | Connected; repositories saved. |
| `…/settings?github=requested` | A GitHub organization member asked its admins to approve the install. |
| `…/settings?github_error=forbidden_installation` | GitHub says this user can't access that installation. |
| `…/settings?github_error=already_connected` | Another DevTrack organization has it. |
| `…/settings?github_error=wrong_user` / `login_required` / `forbidden` | A different user, nobody, or someone no longer an owner or admin finished the flow. |
| `…/settings?github_error=unverified` | No `code`: user authorization during installation is off in the GitHub App. |
| `…/settings?github_error=github_failed` / `not_configured` | GitHub API error, or the server lost its settings. |
| `/app?github_error=invalid_state` | Missing, tampered or expired state. |
| `/app?github=updated` | The repository selection was changed on GitHub without starting from DevTrack (webhooks update the list). |

### A task's GitHub activity

| Endpoint | Who | Response |
|---|---|---|
| GET `/organizations/:orgId/tasks/:taskId/github` | any member | `200 { "pullRequests": PullRequest[], "commits": Commit[] }`, newest first, at most 50 each. |

```json
{
  "pullRequests": [{
    "id": "…", "repository": "acme/website", "number": 7, "title": "Navbar fixes",
    "url": "https://github.com/acme/website/pull/7",
    "state": "open | closed | merged", "draft": false,
    "reviewDecision": "none | approved | changes_requested",
    "authorLogin": "arjun", "headRef": "web-1-navbar",
    "openedAt": "2026-12-29T09:00:00.000Z", "updatedAt": "2026-12-29T12:00:00.000Z"
  }],
  "commits": [{
    "id": "…", "repository": "acme/website", "sha": "abcdef1234567…", "shortSha": "abcdef1",
    "message": "Fix WEB-1 navbar (first line only)", "url": "https://github.com/…",
    "authorName": "Arjun Singh", "authorLogin": "arjun", "branch": "main",
    "committedAt": "2026-12-29T10:00:00.000Z"
  }]
}
```

## Notifications

The logged-in user's own notifications, across all their organizations, newest first. Created when:

| Type | Who is notified | Email by default |
|---|---|---|
| `task_assigned` | the new assignee (on create or reassignment) | on (`assigned`) |
| `task_commented` | the task's assignee and creator | on (`comments`) |
| `task_status_changed` | the assignee | off (`statusChanges`) |
| `pr_merged`, `pr_changes_requested` | assignees of the tasks the pull request is linked to | off (`pullRequests`) |
| `invited_to_org` | the invited person, only if they already have an account. No link: the invitation email has it | never (the invitation email is always sent) |
| `added_to_project` | new project members | off (`projectAdded`) |

Nobody is notified about their own action. A notification or email failure never fails the request that caused it. Notifications are deleted after 90 days.

| Endpoint | Response |
|---|---|
| GET `/notifications?limit=20&before=<id>` | `200 { "notifications": Notification[], "unreadCount", "nextCursor" }`. `limit` 1–50; pass `nextCursor` as `before` for older ones. |
| GET `/notifications/unread-count` | `200 { "unreadCount" }` |
| POST `/notifications/:notificationId/read` | `200 { "notification", "unreadCount" }`. `404` for someone else's. |
| POST `/notifications/read-all` | `200 { "updated", "unreadCount": 0 }` |
| GET `/notifications/settings` | `200 { "email": { "assigned", "comments", "statusChanges", "pullRequests", "projectAdded" } }` (booleans) |
| PATCH `/notifications/settings` | Body `{ "email": { "statusChanges": true } }` (any subset). Unknown keys: `400`. |

```json
{
  "id": "…", "type": "task_assigned",
  "message": "Priya Mehta assigned you WEB-12: Fix the navbar",
  "excerpt": null,
  "link": "/app/o/<orgId>/projects/<projectId>/board?task=<taskId>",
  "organizationId": "…", "organizationName": "Acme Labs",
  "read": false, "createdAt": "2026-12-30T09:00:00.000Z"
}
```

### Email delivery

`BREVO_API_KEY` set: emails go through Brevo's web API (needed on Render's free tier, which blocks SMTP ports 465 and 587). Otherwise `SMTP_HOST` set: SMTP (e.g. Brevo `smtp-relay.brevo.com:587`). Neither: the email is printed to the backend console. The sender is `EMAIL_FROM`, which must be an address verified in Brevo.

## Announcements

| Endpoint | Who | Notes |
|---|---|---|
| POST `/organizations/:orgId/announcements` | owner, admin | To everyone in the organization except the sender. |
| POST `/organizations/:orgId/projects/:projectId/announcements` | owner, admin, the project manager who leads it | To the project's members except the sender. `409 PROJECT_ARCHIVED` on an archived project. |

Body `{ "subject": "…" (1–150), "body": "…" (1–5000) }` (trimmed; unknown keys: `400`). Response `201 { "announcement": { "id", "subject", "recipientCount" } }`. At most 5 per sender per hour: `429 TOO_MANY_ANNOUNCEMENTS`.

Each recipient gets an `announcement` notification ("Priya Mehta announced to Website: Release moved", with the start of the message; it opens the project or the dashboard) and an email with the whole message, unless they turned off **Announcements** (`email.announcements`, on by default). The email's subject is `[<organization or project>] <subject>`, its sender shows as "<name> via DevTrack" from the `EMAIL_FROM` address, and replies go to the sender (Reply-To).
