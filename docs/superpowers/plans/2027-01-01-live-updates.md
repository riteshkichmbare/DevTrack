# Live Updates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Boards, task panels, comments and the notification bell update for everyone without a refresh.

**Architecture:** Socket.IO attaches to the existing HTTP server and authenticates with the same JWT
cookie. Each socket sits in `user:<id>` and, while a project page is open, `project:<id>`. Controllers
emit small events after successful writes, skipping the sender's own socket (`X-Socket-Id` header).
The frontend keeps one socket and patches or invalidates only the affected TanStack Query entries.

**Tech Stack:** socket.io 4 + cookie (backend), socket.io-client 4 (frontend), Vitest + supertest.

**Spec:** `docs/superpowers/specs/2027-01-01-team-features-design.md` (section 1, plus the anti-goals and
"Calls made" list).

## Global Constraints

- Visibility follows `utils/projectPermissions.ts`: any member of the project's organization may join
  its room. Nothing becomes visible that the REST API wouldn't show that user.
- Event payloads never contain per-viewer fields (`canDelete`, `canEdit`).
- Live updates patch caches or invalidate one query; never invalidate a whole org's task cache per event.
- No real email from tests or test servers (`SMTP_HOST= BREVO_API_KEY=`).
- Socket failures are silent: the app keeps working over REST, no error toasts.
- Mock mode (`VITE_ENABLE_MOCKS=true`) does not open a socket.
- Commit on `Ritesh`, do not push. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Event contract (shared by all tasks)

| Event | Room | Payload |
|---|---|---|
| `task:created` | `project:<id>` | `{ projectId, task: PublicTask }` |
| `task:updated` | `project:<id>` | `{ projectId, task: PublicTask, renumbered: boolean }` |
| `task:deleted` | `project:<id>` | `{ projectId, taskId }` |
| `comment:created` / `comment:updated` | `project:<id>` | `{ projectId, taskId, commentId }` |
| `comment:deleted` | `project:<id>` | `{ projectId, taskId, commentId }` |
| `github:changed` | `project:<id>` | `{ projectId, taskIds: string[] }` |
| `notification:created` | `user:<id>` | `{ id }` |

Client → server: `project:join` `(projectId, ack({ ok: boolean }))`, `project:leave` `(projectId)`.
`PublicTask` = `taskToResponse(...)` without `canDelete`.

## Review Focus

1. Reconnecting after sleep or a network drop: the client rejoins its open project room and refetches that project's task list once.
2. Logging out, then in as someone else in the same tab: the old socket is closed and a new one opens with the new cookie.
3. Switching between projects quickly: the old room is left, and no events from the old project touch the new board.
4. Your own drag or edit never jumps or flickers from its own echo.
5. Someone else edits the task you have open: your unsaved title or description text is not overwritten.

---

### Task 1: Realtime server with cookie auth and rooms

**Files:**
- Create: `backend/src/realtime/io.ts`, `backend/src/utils/session.ts`
- Modify: `backend/src/middleware/requireAuth.ts`, `backend/src/server.ts`, `backend/package.json`
- Test: `backend/tests/realtime.test.ts`, `backend/tests/helpers/sockets.ts`

**Interfaces:**
- Produces:
  - `userFromToken(token: unknown): Promise<UserDocument | null>` in `utils/session.ts`. It holds the
    checks requireAuth does today (valid JWT, user exists, token not older than `passwordChangedAt`).
    `requireAuth` calls it, keeping the expired-session message.
  - In `realtime/io.ts`:
    - `attachRealtime(server: http.Server): Server`, with CORS `{ origin: env.CLIENT_URL, credentials: true }`
    - `closeRealtime(): Promise<void>`
    - `emitToProject(projectId: string, event: string, payload: object, exceptSocketId?: string | null): void`
    - `emitToUser(userId: string, event: string, payload: object): void`
    - `socketIdFrom(req: Request): string | null`, which reads `X-Socket-Id`
    - Every emit is a no-op when `attachRealtime` hasn't run, so existing REST tests are unaffected.
  - `connectSocket(port: number, cookie?: string): Promise<ClientSocket>` in `tests/helpers/sockets.ts`.
    It resolves on `connect` and rejects on `connect_error`.

- [ ] **Step 1: Write failing tests** in `realtime.test.ts`. Start `createServer(createApp())` with
  `attachRealtime` on port 0, and take the cookie from the `set-cookie` of `POST /auth/register`.
  - `rejects a socket without a cookie`: `connectSocket(port)` rejects.
  - `rejects a tampered cookie`: `devtrack_token=abc` rejects.
  - `rejects a token issued before a password change`: set `passwordChangedAt` to the future, then it rejects.
  - `lets an org member join a project room`: owner creates org + project; a second user is added to
    the org (not the project); `project:join` acks `{ ok: true }`.
  - `refuses a project in another organization`: acks `{ ok: false }`.
  - `refuses an unknown or malformed project id`: `'nope'` and a random ObjectId both ack `{ ok: false }`.
- [ ] **Step 2:** `npm test -- realtime` shows FAIL (module not found).
- [ ] **Step 3:** `npm i socket.io cookie` and `npm i -D socket.io-client`. Implement session.ts and
  io.ts. io.ts parses the cookie header with `cookie.parse`, gets the user via `userFromToken`, and
  joins `user:<id>`. On `project:join`:
  1. validate the ObjectId
  2. load the project
  3. require a `MembershipModel` for `(user, project.organization)`
  4. then join and ack

  Wire `attachRealtime(server)` in `server.ts` in place of the Month 2 comment, and call
  `closeRealtime()` in shutdown.
- [ ] **Step 4:** `npm test` passes, including the old suites.
- [ ] **Step 5:** Commit: `Live updates: Socket.IO server with cookie auth and project rooms`.

### Task 2: Emit events from tasks, comments, notifications and GitHub

**Files:**
- Modify: `backend/src/controllers/task.controller.ts`, `comment.controller.ts`, `utils/notify.ts`, `utils/githubEvents.ts`
- Test: `backend/tests/realtime.test.ts` (new `describe('events')`)

**Interfaces:**
- Consumes: `emitToProject`, `emitToUser`, `socketIdFrom`, `connectSocket` (Task 1).
- Produces: `taskToPublic(task: TaskDocument, project: ProjectDocument)` returning `PublicTask`.
  `taskToResponse` becomes `{ ...taskToPublic(...), canDelete }`.

- [ ] **Step 1: Write failing tests.** Setup: owner A and member B are both in the project, and each has
  a socket joined to the project room.
  - `task:created reaches others but not the sender`: A posts a task with header `X-Socket-Id: <A's socket id>`.
    B receives `{ projectId, task.id }` and `task.canDelete` is undefined. A's socket receives nothing
    within 300 ms.
  - `PATCH and POST /move emit task:updated` with the new status and `renumbered: false`.
  - `DELETE emits task:deleted` with `taskId`.
  - Comment create, edit and delete emit `comment:created`, `comment:updated` and `comment:deleted` with ids only.
  - `assigning B sends notification:created to B's user room only`: a third org member's socket gets nothing.
- [ ] **Step 2:** Tests FAIL (no events).
- [ ] **Step 3:** Emit after each successful write.
  - `updateTask`: `renumbered` is true when `renumberColumn` ran.
  - `moveTask`: `renumbered` is true when it renumbered.
  - `notify()`: emit one `notification:created { id }` per inserted doc to `user:<recipient>`.
  - `githubEvents.ts`: wherever task links for a pull request or commit are saved, emit
    `github:changed` per project with the linked task ids.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** Commit: `Live updates: broadcast task, comment, notification and GitHub changes`.

### Task 3: Frontend socket, cache patching and live notifications

**Files:**
- Create: `frontend/src/lib/realtime.ts`, `frontend/src/hooks/useRealtime.ts`
- Modify:
  - `frontend/src/services/api.ts`
  - `frontend/src/hooks/useNotifications.ts`
  - `frontend/src/layouts/AppLayout.tsx`
  - `frontend/src/pages/BoardPage.tsx`, `ProjectDetailPage.tsx`
  - `frontend/src/hooks/useAuth.ts` (logout)
  - `frontend/vite.config.ts`
  - `package.json`

**Interfaces:**
- Consumes: the event contract above, plus `projectTasksQueryKey`, `taskQueryKey`, `tasksRoot` from
  `hooks/useTasks.ts`, `NOTIFICATIONS_QUERY_KEY`, and the GitHub query key in `hooks/useGithub.ts`.
- Produces:
  - `getSocket(): Socket | null`: a lazy singleton built with `io(apiOrigin, { withCredentials: true })`,
    where `apiOrigin` comes from `VITE_API_URL` or the page origin. Returns null in mock mode.
  - `disconnectSocket(): void`
  - `useRealtime(): void`, mounted once in AppLayout:
    - connects while logged in
    - on `notification:created`, invalidates `NOTIFICATIONS_QUERY_KEY`
    - on reconnect, invalidates notifications once
  - `useLiveProject(orgId: string, projectKeyOrId: string, projectId: string | undefined): void`.
    It joins the room when `projectId` is known, leaves on unmount or change, and rejoins on every `connect`.
    Handlers use the hook's own query keys:
    - `task:updated`: replace the task in the list and in the detail cache, keeping the cached
      `canDelete`. If `renumbered`, invalidate the list instead.
    - `task:created`: invalidate the list.
    - `task:deleted`: remove it from the list and remove its detail query.
    - `comment:*`: invalidate that task's detail query.
    - `github:changed`: invalidate those tasks' GitHub queries.
    - On reconnect: invalidate the list once.

- [ ] **Step 1:** `npm i socket.io-client`. Add `'/socket.io': { target: 'http://localhost:5000', ws: true }`
  to the Vite proxy. Do the same in the scratchpad `vite.e2e.mjs`, with port 5077.
- [ ] **Step 2:** Implement `realtime.ts`. `api()` adds `X-Socket-Id` when `getSocket()?.id` is set, and
  `useLogout` / `useDeleteAccount` call `disconnectSocket()`.
- [ ] **Step 3:** Implement `useRealtime` and `useLiveProject`, and mount them in AppLayout, BoardPage
  and ProjectDetailPage. Remove `refetchInterval: 30_000` from notifications. The task panel must
  keep a field the user is typing in: check its title and description inputs only sync from props
  while not focused or dirty.
- [ ] **Step 4:** Verify with `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`, both clean.
- [ ] **Step 5: Browser check (two people).** Use Playwright with two contexts, Ritesh and a second seeded
  member, both on `/app/acme-labs/projects/WEB/board`.
  1. A drags a card to another column: B's board shows it there within 2 s, with no reload.
  2. A comments on an open task: B's panel shows the comment.
  3. A assigns B: B's bell count rises with no reload.
  4. Drop B's network for 5 s, change something as A, restore: B catches up.
  5. A's own board never flickers on its own drag.
  6. B opens the API board, then the WEB board; A moves an API card: B's WEB board is untouched.
  7. B logs out and logs in as another member in the same tab: the socket reconnects as the new user, and the bell shows their count.
- [ ] **Step 6:** Commit: `Live updates: realtime board, comments and notifications in the app`.
