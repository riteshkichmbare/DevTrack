# Activity History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every task shows who changed what, and when, mixed in with its comments.

**Architecture:** A new `Activity` collection is written by the task controllers and GitHub link code after successful changes. `GET /tasks/:taskId` returns the task's activity next to its comments. An `activity:created` live event makes open panels reload. The task panel renders one timeline of comments and activity, with a "Comments only" toggle.

**Tech Stack:** Mongoose 9, Express 5, Vitest + supertest (backend); React 19, TanStack Query (frontend).

**Spec:** `docs/superpowers/specs/2027-01-01-team-features-design.md`, section 2.

## Global Constraints

- Recorded only after the write succeeded. Recording never fails the request: log and move on.
- The description text is never stored in activity; only "edited the description".
- Values are stored as short display strings (status label, person name, `YYYY-MM-DD`, labels joined with ", "), so lines still read correctly after people leave.
- Deleted with the task, its project and its organization (every place comments are deleted today).
- Visibility follows the task: anyone who can `GET` the task sees its activity.
- Tests use `MONGODB_TEST_URI=mongodb://127.0.0.1:27017` (the in-memory server can't start on this machine).
- Commit on `Ritesh`, no push. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A drag within the same column (position only) records nothing. A drag to another column records one status change.
2. A PATCH that sends unchanged values (same title, same labels in the same order) records nothing.
3. A PATCH changing several fields at once records one entry per field, in a stable order.
4. A task with hundreds of entries: the panel shows the newest 200 with a "show earlier" note, and the response stays small.
5. An actor who has since left the organization still shows up by the name stored at the time.

---

### Task 1: Activity model, recording and API

**Files:**
- Create: `backend/src/models/activity.model.ts`, `backend/src/utils/activity.ts`
- Modify:
  - `backend/src/controllers/task.controller.ts`
  - `backend/src/utils/taskKeys.ts`
  - `backend/src/utils/githubEvents.ts` (merged pull request)
  - `backend/src/utils/taskCleanup.ts`, `backend/src/utils/organizationCleanup.ts`
- Test: `backend/tests/activity.test.ts`

**Interfaces:**
- Produces:
  - `ACTIVITY_TYPES = ['created','status','assignee','priority','due_date','title','labels','description','github_linked','pr_merged']`
  - Model fields: `organization`, `project`, `task`, `actor` (`User` ref or null), `actorName` (string or null), `type`, `from` (string or null), `to` (string or null), `createdAt`. Index `{ task: 1, createdAt: -1 }`.
  - `recordActivity(entries: ActivityInput[]): Promise<void>` in `utils/activity.ts`. It never throws, and emits `activity:created { projectId, taskId }` per task (the same excluding-socket rule as tasks when `exceptSocketId` is given).
  - `taskChanges(before: TaskSnapshot, after: TaskSnapshot): { type, from, to }[]`: a pure diff in the order status, assignee, priority, due_date, title, labels, description.
  - `GET /tasks/:taskId` response gains `activity: ActivityJson[]`. It holds the newest 200, returned oldest first, plus `activityTotal: number`.
  - `ActivityJson = { id, type, from, to, actor: { userId, name, avatarUrl } | null, createdAt }`. The actor is the populated user if they still exist, else `{ userId: null, name: actorName ?? 'GitHub', avatarUrl: null }`, or null for GitHub events.

- [ ] **Step 1: Write failing tests** in `activity.test.ts`, using the team setup from `tests/tasks.test.ts`:
  - `records who created the task`: POST task, then GET shows `activity[0]` with `{ type: 'created', actor.name: 'Alice' }`.
  - `records each changed field once, in order`: PATCH `{ status: 'in_progress', priority: 'high', title: 'New' }` gives types `['created','status','priority','title']`. Status shows `from: 'To Do', to: 'In Progress'`.
  - `records nothing for unchanged values`: PATCH the same title and labels, and activity length stays 1.
  - `a move within the same column records nothing; to another column records status`.
  - `assignee shows names; due date shows the day; description hides its text`: `to` is `'Dev'`, `'2027-02-03'` and null.
  - `linking a pull request records github_linked once`: call `linkMentionedTasks` twice, one entry, `to` holds `'PR'` or `'commit'`.
  - `activity is deleted with the task`: after DELETE, `ActivityModel.countDocuments({ task })` is 0.
  - `keeps the actor name after they leave the org`: remove Dev after Dev changed something; the entry still says Dev.
  - `returns the newest 200 and the total`: insert 250 directly, then `activity.length === 200`, `activityTotal === 251`, and the last entry is the newest.
- [ ] **Step 2:** `npx vitest run tests/activity.test.ts` fails (module missing).
- [ ] **Step 3:** Implement. In `updateTask` and `moveTask`, snapshot the fields before applying changes and call `recordActivity` after `save()`. `linkMentionedTasks` records `github_linked` only for links it newly inserted (`upsertedIds`), with `to` set to `'PR #<n> <title>'` or `'commit <sha7>'`; pass the display text in from the callers. On merge, record `pr_merged` for each linked task. Add `ActivityModel.deleteMany` next to every `CommentModel.deleteMany`.
- [ ] **Step 4:** Full backend suite passes.
- [ ] **Step 5:** Commit: `Activity history: record task changes and return them with the task`.

### Task 2: Timeline in the task panel

**Files:**
- Modify:
  - `frontend/src/types/task.ts` (`TaskActivity`)
  - `frontend/src/services/tasks.ts`
  - `frontend/src/hooks/useRealtime.ts` (`activity:created` invalidates that task's detail, like comments)
  - `frontend/src/components/board/TaskDetailsSheet.tsx`
- Create: `frontend/src/components/board/ActivityLine.tsx`, `frontend/src/lib/activity.ts` (`activitySentence(a: TaskActivity): string`)

- [ ] **Step 1:** Add the types and `activitySentence`. Sentences use the actor's name and the stored values. Examples:
  - "moved this from To Do to In Progress"
  - "assigned this to Dev" / "unassigned Dev" / "set priority to High"
  - "set the due date to 3 Feb" / "removed the due date"
  - "renamed this from "Old" to "New"" / "changed the labels to frontend, bug"
  - "edited the description" / "created this task"
  - "linked PR #12 Fix navbar" / "PR #12 Fix navbar was merged"
- [ ] **Step 2:** Rename the Comments section to "Activity". It renders comments and activity merged by `createdAt`, oldest first. Comments keep their current look; activity entries are one small muted line each (avatar dot, sentence, relative time). When `activityTotal > activity.length`, show "Showing the latest 200 changes" at the top.
  - A "Comments only" switch in the header, saved in localStorage under `devtrack-activity-comments-only`.
  - The comment box stays at the bottom.
- [ ] **Step 3:** Run `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`; both must be clean.
- [ ] **Step 4: Browser check.** Open WEB-1, then:
  - change status, priority and due date, and see three lines appear in order with your name
  - as a second user change the title, and see the line appear live in the first user's panel
  - toggle "Comments only" so only comments show, reload, and it's still on
  - check the layout at 390px wide
- [ ] **Step 5:** Commit: `Activity history: timeline in the task panel`.
