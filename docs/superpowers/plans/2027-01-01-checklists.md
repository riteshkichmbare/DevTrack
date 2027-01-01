# Checklists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A task can be broken down into a checklist that anyone who can edit the task can add to, tick off, edit, delete and reorder. Cards show progress ("3/5").

**Architecture:** Items are embedded in the task document and changed through small endpoints under the task. Each endpoint is one atomic Mongo update, so two people ticking at once don't lose each other's change. Every change answers with the task, broadcasts `task:updated`, and ticking an item off records a `checklist_done` history line.

**Tech Stack:** Mongoose 9, Express 5, Zod 4, Vitest (backend); React 19, TanStack Query, dnd-kit (frontend).

**Spec:** `docs/superpowers/specs/2027-01-01-team-features-design.md`, section 3.

## Global Constraints

- Item text is 1–300 characters after trimming. At most 50 items per task.
- Item shape: `{ _id, text, done, doneBy (User ref or null), doneAt (Date or null) }`. The order is the array order.
- The same permissions as editing a task: `requireTaskEditor` + `requireActiveProject`.
- Only ticking an item records history: `checklist_done`, with `to` set to the item text. Unticking, adding, editing and deleting record nothing.
- Tests use `MONGODB_TEST_URI=mongodb://127.0.0.1:27017`.
- Commit on `Ritesh`, no push. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Two people tick different items at the same moment: both stay ticked.
2. Adding the 51st item fails with a clear message and adds nothing, even when two adds race at 50.
3. A reorder request whose ids don't match the current items exactly (missing, extra or duplicate) is rejected and changes nothing.
4. Ticking an item that is already ticked records no second history line.
5. An item id from another task is a 404, never a change to the wrong task.

---

### Task 1: Checklist API

**Files:**
- Modify:
  - `backend/src/models/task.model.ts` (embedded `checklist`)
  - `backend/src/models/activity.model.ts` (add `checklist_done`)
  - `backend/src/validators/task.validators.ts`
  - `backend/src/routes/task.routes.ts`
  - `backend/src/controllers/task.controller.ts` (`taskToPublic` gains `checklist`)
- Create: `backend/src/controllers/checklist.controller.ts`
- Test: `backend/tests/checklist.test.ts`

**Interfaces:**
- Produces:
  - `POST /tasks/:taskId/checklist { text }` returns `201 { task }`.
  - `PATCH /tasks/:taskId/checklist/:itemId { text?, done? }` returns `{ task }` (at least one field).
  - `DELETE /tasks/:taskId/checklist/:itemId` returns `{ task }`.
  - `PUT /tasks/:taskId/checklist/order { itemIds: string[] }` returns `{ task }`.
  - Task JSON gains `checklist: { id, text, done, doneBy: { userId, name } | null, doneAt: string | null }[]`.

- [ ] **Step 1: Write failing tests** in `checklist.test.ts`:
  - `adds items in order and returns them on the task`: after two POSTs, the task's `checklist` texts are `['Design', 'Build']`, both `done: false`.
  - `rejects empty and overlong text`: `'  '` and 301 chars both give 400.
  - `ticks and unticks, recording who`: PATCH `{ done: true }` gives `doneBy.name` Dev and `doneAt` set; `{ done: false }` clears both.
  - `ticking records one history line; ticking again records none`: two PATCHes with `done: true` leave 1 `checklist_done` entry, with `to` set to the item text.
  - `two ticks at once both stick`: `Promise.all` PATCH on items A and B, then both are done.
  - `stops at 50 items, even when adds race`: seed 49, fire 3 parallel POSTs, get exactly 1×201 and 2×400, and length is 50.
  - `edits and deletes an item`.
  - `reorders only with the exact set of ids`: the right order works; missing, extra and duplicate ids each give 400 with the order unchanged.
  - `an item id from another task is 404`.
  - `people outside the project can't change it`: an org member who isn't on the project gets 403.
  - `broadcasts task:updated`: reuse `tests/helpers/sockets.ts`; a teammate receives it with the new `checklist`.
- [ ] **Step 2:** The tests fail.
- [ ] **Step 3:** Implement with single atomic updates:
  - add: filter `{ _id, 'checklist.49': { $exists: false } }` with `$push`; no match means 400 "A checklist can have at most 50 items".
  - tick or edit: filter `{ _id, 'checklist._id': itemId }` with positional `$set`. For ticking, add `'checklist.done': false` to the filter via `$elemMatch`, so only a real change records history.
  - delete: `$pull`.
  - reorder: validate that `itemIds` is a permutation of the current ids, then a conditional `$set` whose filter requires the same ids and size; no match means 409 "The checklist changed, try again".

  Then respond the way `updateTask` does: populate, respond, `broadcastTask('task:updated')`.
- [ ] **Step 4:** The full backend suite passes.
- [ ] **Step 5:** Commit: `Checklists: API for adding, ticking, editing, deleting and reordering items`.

### Task 2: Checklist in the task panel and progress on cards

**Files:**
- Modify:
  - `frontend/src/types/task.ts`, `frontend/src/services/tasks.ts`
  - `frontend/src/hooks/useTasks.ts`: `useChecklist(orgId, projectId, taskId)` with `add`, `update`, `remove` and `reorder` mutations. Ticking is optimistic and rolls back on error; each success calls `cache.putTask` and reloads the open task's history, like `useUpdateTask`.
  - `frontend/src/components/board/TaskDetailsSheet.tsx`
  - `frontend/src/components/board/TaskCard.tsx`
  - `frontend/src/lib/activity.ts` ("completed "<text>"")
  - `frontend/src/mocks` (default `checklist: []`)
- Create: `frontend/src/components/board/TaskChecklist.tsx`

- [ ] **Step 1:** `TaskChecklist` sits between Description and GitHub.
  - Heading "Checklist" with "3 of 5" and a thin progress bar.
  - Each row: a checkbox, then the text; clicking the text edits it inline (Enter or blur saves, Escape cancels). A delete button appears on hover or focus. A drag handle reorders rows with dnd-kit sortable.
  - An "Add an item" input at the bottom: Enter adds and keeps focus for the next item.
  - Read-only viewers see the ticks but can't change anything.
  - Errors show a toast and roll back.
- [ ] **Step 2:** `TaskCard` shows a `ListChecks` badge "3/5" when the checklist isn't empty. It turns green when all are done, and has an aria-label of "3 of 5 checklist items done".
- [ ] **Step 3:** Run `npx tsc --noEmit -p tsconfig.app.json` and `npm run build`; both must be clean.
- [ ] **Step 4: Browser check.**
  - Add 3 items with Enter, tick 1: the card shows 1/3, and the history reads "completed …".
  - Edit one item and delete one.
  - Drag to reorder: the new order stays after a reload.
  - A second user ticks an item: the first user's panel and card update live.
  - The layout fits at 390px wide.
- [ ] **Step 5:** Commit: `Checklists: checklist in the task panel and progress on cards`.
