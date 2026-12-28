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

### PATCH `/auth/me`

Updates the logged-in user's own profile. Body: `{ "name": "New Name" }` (2–50 characters, trimmed).
Other fields (email, password...) are ignored here.

| Status | Result |
|---|---|
| 200 | `{ "user": User }` |
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED` |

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

Tasks live under `/organizations/:orgId/projects/:projectId/tasks` and get the project rules above
(another organization's project or task is `404`). Tasks are addressed by **number**: `/tasks/42` is `DT-42`.

### Who can do what

| Action | Who |
|---|---|
| See tasks, labels and comments | Every organization member |
| Create, edit, move, assign tasks; comment | Project members, plus owners, admins and the project lead (`project.canEditTasks`) |
| Delete a task | Its creator, owners, admins, the project lead (`task.canDelete`) |
| Create, edit, delete labels | Owners, admins, the project lead (`project.canManage`) |
| Edit a comment | Its author only (`comment.canEdit`) |
| Delete a comment | Its author, owners, admins, the project lead (`comment.canDelete`) |

Archived projects are read-only: every write returns `409 PROJECT_ARCHIVED`.

### Rules

- **Keys**: the project key plus a number, `DT-1`, `DT-2`... Numbers are given out atomically (no duplicates even
  when tasks are created at the same moment) and are **never reused**: after deleting `DT-5` the next task is still `DT-6`+.
- **Statuses** (the Kanban columns, in order): `todo`, `in_progress`, `in_review`, `done`.
- **Priorities**: `none`, `low`, `medium`, `high`, `urgent`.
- **Assignee**: one person or `null`, and must be a member of the project (otherwise `400`).
  People who leave the project or organization are unassigned automatically.
- **Labels**: must belong to the same project (otherwise `400`); at most 20 per task.
- **Due date**: a calendar day, `"YYYY-MM-DD"`, or `null`.
- `completedAt` is set when a task enters `done` and cleared when it leaves; `statusChangedAt` records every status change.
- Deleting a task deletes its comments.

### Task object

```json
{
  "id": "6680cc...",
  "key": "DT-42",
  "number": 42,
  "projectId": "6670bb...",
  "organizationId": "6660aa...",
  "title": "Fix login cookie",
  "description": "",
  "status": "in_progress",
  "priority": "high",
  "assignee": { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null },
  "labels": [{ "id": "6690dd...", "name": "Bug", "color": "#ef4444" }],
  "dueDate": "2027-01-31",
  "position": 2500,
  "completedAt": null,
  "statusChangedAt": "2026-12-28T10:00:00.000Z",
  "commentCount": 3,
  "createdBy": { "userId": "665f1c...", "name": "Shreya", "email": "shreya@example.com", "avatarUrl": null },
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z",
  "canDelete": true
}
```

`assignee` and `createdBy` are `null` when empty (or the account was deleted). `position` orders tasks inside
their column (smaller first); the client never sets it directly, it uses `/move`.

### GET `.../projects/:projectId/tasks` (any member)

The whole board, sorted by `position`: group by `status` for the columns. At most 1000 tasks.

Query (all optional): `status`, `priority`, `assignee` (`me`, `none` or a user id), `label` (label id),
`q` (searches the title; `42` or `DT-42` also finds that task).

| Status | Result |
|---|---|
| 200 | `{ "tasks": Task[] }` |
| 400 | `VALIDATION_ERROR` |

### POST `.../projects/:projectId/tasks` (project members and managers)

Body: `{ "title": "Fix login", "description"?, "status"?: "todo", "priority"?: "none", "assigneeId"?, "labelIds"?: [], "dueDate"?: "2027-01-31" }`

Title 1–200 characters, description up to 10,000. The task goes to the bottom of its column.

| Status | Result |
|---|---|
| 201 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR`, an assignee outside the project, or a label from another project |
| 403 | `FORBIDDEN`: not on the project |
| 409 | `PROJECT_ARCHIVED` |

### GET `.../projects/:projectId/tasks/:taskNumber` (any member)

| Status | Result |
|---|---|
| 200 | `{ "task": Task }` |
| 404 | `NOT_FOUND` |

### PATCH `.../projects/:projectId/tasks/:taskNumber` (project members and managers)

Body: any of `title`, `description`, `status`, `priority`, `assigneeId` (`null` unassigns), `labelIds`
(replaces all labels), `dueDate` (`null` clears). Changing `status` here puts the task at the bottom of the new column.

| Status | Result |
|---|---|
| 200 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR` (including an empty body), bad assignee or label |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### POST `.../projects/:projectId/tasks/:taskNumber/move` (project members and managers)

Kanban drag and drop. Body: `{ "status": "in_review", "beforeId"?: "...", "afterId"?: "..." }`

- `beforeId`: the task that will be **just above** it. `afterId`: the task **just below** it. Both must be in the target column.
- Send either one (or both). Neither: the bottom of the column (also how to drop into an empty column).
- The server computes the new `position`; usually only the moved task changes.

| Status | Result |
|---|---|
| 200 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR`, a neighbour not in that column, the task itself, or `beforeId` below `afterId` |
| 403 | `FORBIDDEN` |
| 409 | `PROJECT_ARCHIVED` |

After a move, refetch the board (or update the cache with the returned task).

### DELETE `.../projects/:projectId/tasks/:taskNumber` (creator or manager)

| Status | Result |
|---|---|
| 200 | `null` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

### GET `/organizations/:orgId/tasks/by-key/:taskKey` (any member)

Finds `DT-42` (case ignored) anywhere in the organization: for links, search, and GitHub commit messages later.

| Status | Result |
|---|---|
| 200 | `{ "task": Task, "project": { "id", "key", "name", "status" } }` |
| 404 | `NOT_FOUND` |

## Labels

Per project, like GitHub repository labels. Names are unique inside a project, ignoring case (`Bug` = `bug`).

```json
{ "id": "6690dd...", "projectId": "6670bb...", "name": "Bug", "color": "#ef4444" }
```

| Endpoint | Who | Body | Result |
|---|---|---|---|
| GET `.../projects/:projectId/labels` | any member | | `200 { "labels": Label[] }`, A–Z |
| POST `.../projects/:projectId/labels` | managers | `{ "name": "Bug", "color": "#ef4444" }` | `201 { "label": Label }` |
| PATCH `.../projects/:projectId/labels/:labelId` | managers | `{ "name"?, "color"? }` | `200 { "label": Label }` |
| DELETE `.../projects/:projectId/labels/:labelId` | managers | | `200 null`, and removed from every task |

Name 1–30 characters; color `#rrggbb` (stored lowercase). Errors: `400 VALIDATION_ERROR`, `403 FORBIDDEN`,
`404 NOT_FOUND`, `409 CONFLICT` (name taken), `409 PROJECT_ARCHIVED`.

## Comments

Under `.../projects/:projectId/tasks/:taskNumber/comments`.

```json
{
  "id": "66a0ee...",
  "taskId": "6680cc...",
  "body": "Fixed in the latest commit",
  "author": { "userId": "665f1c...", "name": "Shreya", "email": "shreya@example.com", "avatarUrl": null },
  "editedAt": null,
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z",
  "canEdit": true,
  "canDelete": true
}
```

| Endpoint | Who | Result |
|---|---|---|
| GET `.../comments?limit=50&cursor=...` | any member | `200 { "comments": Comment[], "nextCursor": string \| null }`, oldest first |
| POST `.../comments` `{ "body": "..." }` | project members and managers | `201 { "comment": Comment }` |
| PATCH `.../comments/:commentId` `{ "body": "..." }` | the author | `200 { "comment": Comment }`, sets `editedAt` |
| DELETE `.../comments/:commentId` | the author or a manager | `200 null` |

Body 1–5000 characters. `limit` is 1–100 (default 50); pass `nextCursor` as `cursor` for the next page.
The task's `commentCount` is kept up to date. Errors: `400`, `403`, `404`, `409 PROJECT_ARCHIVED`.

---

## Tasks: Person B's proposal (NOT what the backend implements yet)

> **To reconcile:** the backend implements the Tasks, Labels and Comments sections above. This proposal differs
> (statuses, labels, URLs, moves, summary). One of the two must change before the mocks are turned off.
>
> **Status: proposed by Person B, to agree with Person A.** The frontend board is built against this
> contract with MSW mocks (`frontend/src/mocks`, `VITE_ENABLE_MOCKS=true`). When the real endpoints
> exist, turn the mocks off; any difference means either the code or this section must change.

Tasks live under the organization, like projects, so the organization access rules apply automatically
(outsiders and other organizations get `404`).

#### Statuses, priorities and order

- `status`: `backlog`, `todo`, `in_progress`, `in_review`, `completed`, `blocked` (the six board columns).
  "Open" means every status except `completed`.
- `priority`: `low`, `medium` (default), `high`, `urgent`.
- `position`: a number that orders tasks **inside one column** (smaller = higher up).
  - A new task goes to the bottom: `position = (largest position in that column) + 1000`, or `1000` if empty.
  - Moving a task: the client sends the new `status` and a `position` **between its new neighbours**
    (the midpoint; `before / 2` at the top; `after + 1000` at the bottom). Only the moved task changes.
  - If two neighbours get closer than `0.001`, the server renumbers that column (1000, 2000, …) and the
    client refetches the board.
- `key`: `<project key>-<number>`, e.g. `WEB-12`. Numbers count up per project, start at 1 and are never reused.
- `dueDate`: a calendar day `"YYYY-MM-DD"` (no time zone), or `null`. **Overdue** = `dueDate` before today and status not `completed`.
- `labels`: up to 10 strings, each 1–30 characters, trimmed; duplicates (case-insensitive) are dropped.
- `completedAt` is set when the status becomes `completed` and cleared when it leaves it.

#### Who can do what

| Action | Who |
|---|---|
| See a project's tasks and comments | any member of the organization |
| Create, edit, move tasks; comment | project members, plus admins and owners |
| Delete a task | its creator, the project's managers (`canManage`), admins and owners |
| Anything that changes an **archived** project's tasks | nobody: `409 PROJECT_ARCHIVED` |

The task object's `canDelete` tells the UI whether to show **Delete**.

#### Task object

```json
{
  "id": "6680cc...",
  "projectId": "6670bb...",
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
  "createdBy": { "userId": "665f1c...", "name": "Ritesh" },
  "commentCount": 2,
  "completedAt": null,
  "createdAt": "2026-12-28T10:00:00.000Z",
  "updatedAt": "2026-12-28T10:00:00.000Z",
  "canDelete": true
}
```

`assignee` must be a member of the project (otherwise `400`); `null` when unassigned.

#### Comment object

```json
{
  "id": "6690dd...",
  "taskId": "6680cc...",
  "author": { "userId": "665f1c...", "name": "Ritesh", "email": "ritesh@example.com", "avatarUrl": null },
  "body": "Started on this today.",
  "createdAt": "2026-12-28T11:00:00.000Z"
}
```

#### GET `/organizations/:orgId/projects/:projectId/tasks` (any member)

Every task of the project, **not paginated** (the board needs them all), sorted by `status` then `position`.

| Status | Result |
|---|---|
| 200 | `{ "tasks": Task[] }` |
| 404 | `NOT_FOUND` |

#### POST `/organizations/:orgId/projects/:projectId/tasks`

Body: `{ "title": "...", "status"?: "todo", "description"?: "", "priority"?: "medium", "assigneeId"?: "...", "dueDate"?: "2027-01-05", "labels"?: [] }`

Title 1–200 characters, description up to 10 000. Default status `todo`. The server assigns `key`, `number` and `position`.

| Status | Result |
|---|---|
| 201 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR`, or an assignee who is not a project member |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

#### GET `/organizations/:orgId/tasks/:taskId` (any member)

| Status | Result |
|---|---|
| 200 | `{ "task": Task, "comments": Comment[] }` (comments oldest first) |
| 404 | `NOT_FOUND` |

#### PATCH `/organizations/:orgId/tasks/:taskId`

Body: any of `title`, `description`, `status`, `position`, `priority`, `assigneeId` (`null` unassigns), `dueDate` (`null` clears), `labels`.

| Status | Result |
|---|---|
| 200 | `{ "task": Task }` |
| 400 | `VALIDATION_ERROR` (including an empty body) |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

#### DELETE `/organizations/:orgId/tasks/:taskId`

Deletes the task and its comments.

| Status | Result |
|---|---|
| 200 | `null` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

#### POST `/organizations/:orgId/tasks/:taskId/comments`

Body: `{ "body": "..." }` (1–5000 characters after trimming).

| Status | Result |
|---|---|
| 201 | `{ "comment": Comment }` |
| 400 | `VALIDATION_ERROR` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `PROJECT_ARCHIVED` |

#### GET `/organizations/:orgId/tasks/summary` (any member)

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

`assignedToMe` counts **open** tasks only. `byProject` lists every active project, sorted by name, so each card can link to the right board.
