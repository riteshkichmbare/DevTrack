# Team features: live updates, activity, checklists, mentions, estimates, sprints, views, attachments

Date: 1 January 2027. Owner: Ritesh (branch `Ritesh`).

## Why

DevTrack covers the basics (orgs, projects, a board, GitHub links, search, notifications), but next to
Linear or Jira it feels like a single-player tool: you only see a teammate's change after a refresh,
tasks can't be broken down or estimated, and there is no way to plan work in cycles. These eight
features make it hold up as a real team tool in a demo and in daily use.

## Goals

1. **Live updates**: board, task panel, comments and notifications update for everyone without a refresh.
2. **Activity history** on every task: who changed what, and when.
3. **Checklists** inside a task.
4. **@mentions** in comments that notify the person tagged.
5. **Estimates** (story points) and a velocity chart.
6. **Sprints** per project, which double as milestones.
7. **List and calendar views** next to the board, with bulk edits in the list.
8. **File attachments** on tasks and comments, stored in Cloudinary.

## Non-goals

- Multi-server scaling of live updates (a Redis adapter for Socket.IO). One Railway instance today.
- Separate "milestone" objects. A sprint with a name and end date covers it.
- Nested subtasks (tasks inside tasks). Checklists cover "break it down".
- Time tracking (logged hours), Gantt charts, custom fields.
- Emailing mentions. Mentions are in-app and live only (email can come later).

## Anti-goals (failure even if it works)

- Live updates or files that reach anyone who can't already see that task today. Visibility follows the
  existing rule (`utils/projectPermissions.ts`): every org member can view any project's tasks and
  comments; only editing needs project membership or manager rights. This work does not change who
  can see what.
- Attachments readable by anyone who guesses or shares a URL: files are only ever served through our API.
- A slower board: live updates must patch the cache, not refetch everything on every event.
- Real emails sent from tests or test servers (see `SMTP_HOST=` rule).

## Constraints

- Existing stack: Express 5, Mongoose 9, Zod 4, Vitest + supertest + mongodb-memory-server on the
  backend; React 19, TanStack Query, react-router v7, dnd-kit, Tailwind v4, shadcn on the frontend.
- Auth is a JWT in an httpOnly cookie. Permissions follow the existing task rules (project members can
  edit tasks; org roles as today).
- Secrets only in `backend/.env` and Railway variables. Cloudinary: `CLOUDINARY_CLOUD_NAME`,
  `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. If they are missing, the attachment feature is off and
  its UI is hidden; everything else works.
- Each feature is built, tested and committed on its own, in the order below. Push only when asked.

## Approaches considered

- **Live updates**: Socket.IO (chosen: rooms, reconnect and cookie auth out of the box; the server
  already reserves a spot for it), server-sent events (one-way only, no rooms, more hand-rolled code),
  faster polling (simple but laggy and heavy). Chosen: Socket.IO.
- **Attachment storage**: Cloudflare R2 (rejected: needs a card), Railway Volume (paid, single disk),
  MongoDB GridFS (eats the database quota), Cloudinary (chosen by Ritesh: free, no card, thumbnails).
  Storage sits behind a small interface so it can be swapped.
- **Subtasks**: child tasks (heavy: keys, board clutter, permissions) vs. a checklist embedded in the
  task (chosen: light, what most people mean).

## Design, feature by feature (build order)

### 1. Live updates

- Socket.IO on the existing HTTP server, same origin path (`/socket.io`), proxied by Vite in dev.
- Handshake is authenticated with the same JWT cookie; unauthenticated sockets are rejected.
- Rooms: `user:<id>` (notifications), `project:<id>` (tasks, comments, activity, sprints). A socket asks
  to join a project room when a project page opens; the server checks the caller can view that project
  (same rule as the REST read endpoints: a member of its organization) before joining.
- After every successful mutation the server emits a small event with the changed object:
  `task:created | task:updated | task:deleted`, `comment:created | comment:updated | comment:deleted`,
  `activity:created`, `sprint:changed`, `attachment:changed`, `notification:created`.
- The client sends its socket id in an `X-Socket-Id` header; the server excludes that socket from the
  broadcast so your own change isn't applied twice.
- The client patches TanStack Query caches directly (board list, task detail, comments) instead of
  refetching. On reconnect it invalidates the open project's queries once to catch up.
- Notifications stop polling every 30s and arrive by socket; the bell count updates instantly.
- A card moved by someone else animates into its new place on the board.

### 2. Activity history

- New `Activity` collection: organization, project, task, actor (user or null for GitHub), type, field,
  from, to (short display values), createdAt. Indexed by task + createdAt.
- Recorded for: task created; changes to status, assignee, priority, due date, title, labels, points,
  sprint; checklist item completed; attachment added; PR linked/merged (from existing GitHub events).
  Description edits record "edited the description" without storing the text.
- Task panel shows one timeline mixing comments and activity, newest at the bottom, with a toggle
  "Comments only". Lines read like "Priya moved this from To Do to In Review · 2h ago".
- Deleted with the task (and with the org/project cleanup that already exists).

### 3. Checklists

- Embedded array on the task: `{ _id, text (1–300 chars), done, doneBy, doneAt }`, max 50 items, order =
  array order.
- In the task panel: add (Enter adds the next), tick, edit inline, delete, drag to reorder.
- Cards show a small "3/5" badge when a checklist exists; it turns green when complete.
- Endpoints under the task; each change emits `task:updated` and completing an item records activity.

### 4. @mentions

- Typing `@` in a comment opens a suggestion list of the project's members (filtered as you type,
  arrow keys + Enter).
- Stored in the comment body as `@[Display Name](userId)` and rendered as a highlighted name.
- On create/edit the server parses mentions, keeps only project members, and sends a new `mentioned`
  notification to each newly mentioned person (not the author, not twice on edit).

### 5. Estimates and velocity

- `points` on the task: one of 1, 2, 3, 5, 8, 13, or empty.
- Set in the task panel and the create dialog; shown on cards and in the list view.
- Column headers on the board show the points total when any task has points.
- Dashboard: a "Velocity" card showing points completed per week for the last 8 weeks (by
  `completedAt`), plus per sprint when sprints exist. Empty state explains how to start estimating.

### 6. Sprints

- New `Sprint` collection per project: name, goal (optional), startDate, endDate, status
  (`planned | active | completed`). At most one active sprint per project.
- Task gets `sprint` (nullable). Tasks with no sprint form the project backlog.
- Project page gets a Sprints section: create, edit, start, complete. Starting requires dates.
- Board and list get a sprint filter: defaults to the active sprint if there is one, with
  "All tasks" and "No sprint" options. The header shows "Sprint 4 · 5 days left" with its progress.
- Completing a sprint opens a dialog: unfinished tasks move to the next planned sprint or to no sprint.
- Creating, starting and completing sprints uses the existing manager rule (`canManageProject` on the
  backend, the same helper in `frontend/src/lib/permissions.ts`): org owners/admins and project
  managers. Anyone who can edit tasks can move tasks between sprints.

### 7. List and calendar views

- A Board / List / Calendar switch on the board page, kept in the URL (`?view=list`). Filters (search,
  assignee, priority, label, sprint) apply to all three.
- **List**: a table (key, title, status, assignee, priority, points, due date, sprint), sortable by
  clicking headers, grouped by nothing by default. Row click opens the task panel. Checkboxes select
  rows; a bar appears with bulk actions: status, assignee, priority, sprint, delete (with confirm).
  Backed by one bulk endpoint (max 100 tasks, all in the same project, all-or-nothing validation).
  On phones the table becomes stacked rows.
- **Calendar**: month grid of tasks by due date, coloured by status, with today marked. Drag a task to
  another day to change its due date. A side tray lists tasks with no due date, draggable onto a day.
  Week view on phones.

### 8. Attachments

- Upload from the task panel or a comment box: button or drag and drop. Max 10 MB per file, max 20 per
  task. Allowed: images, PDF, text, CSV, Office docs, zip.
- The browser uploads to our API (multipart), the API uploads to Cloudinary as **authenticated**
  assets (images as `image`, everything else as `raw`, which also avoids the free plan's PDF/ZIP
  delivery block). A new `Attachment` collection stores task, comment (optional), uploader, file name,
  size, type, Cloudinary public id and resource type.
- Viewing goes **through our API**, never a Cloudinary URL handed to the browser:
  `GET .../attachments/:id` (download, `Content-Disposition`) and `GET .../attachments/:id/thumb`
  (a small Cloudinary-resized image). The API checks the caller can view the task, fetches from
  Cloudinary with a signed URL server-side, and streams the bytes back with `Cache-Control: private`.
  This is why links can't be shared or guessed: the signed Cloudinary URL never leaves the server.
  Cost: file bytes pass through the API once per view (fine at a 10 MB cap). Storage sits behind a
  small interface (`put`, `get`, `thumb`, `remove`) so it can move to S3/R2 later.
- Images show as thumbnails with a lightbox; other files show name, size and a download link.
- Delete by the uploader or an admin; deleting a task, project or org removes its files from Cloudinary.
- `GET /api/v1/config` (or the existing equivalent) tells the frontend whether attachments are enabled.

## Testing

- Backend: Vitest for every new endpoint and rule (permissions, org isolation, limits, mention parsing,
  sprint rules, bulk edits), plus socket tests with `socket.io-client` (auth rejected, room membership,
  events received, sender excluded). Cloudinary calls are mocked in tests.
- Frontend: typecheck and build; browser screenshots at desktop and phone, dark and light.

## Calls made while writing this up (Ritesh to check)

- Who sees live updates and files: the same people who can see the task today (any org member). No
  access is narrowed or widened.
- Attachments are streamed through our API rather than linked from Cloudinary, so links can't leak.
- Sprint management follows the existing manager rule, not "any project lead".
- Mentions are in-app and live only, no email for now.

## Left to the builder

Exact component structure, file names, event payload shapes, query-cache patch helpers, the calendar
library (or hand-built grid), styling details within the current design language, and index choices.
