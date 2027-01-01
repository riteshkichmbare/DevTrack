# Estimates and Velocity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tasks can carry a story-point estimate (1, 2, 3, 5, 8, 13, or none). Points show on cards and column headers, changes appear in the task's history, and the dashboard gets a Velocity card: points completed per week over the last 8 weeks.

**Architecture:**
- A nullable `points` number on the task, validated against a fixed scale.
- It goes through the existing create, update, live-update and history paths (a new `points` activity type).
- The insights endpoint gains a `velocity` series (8 UTC weeks starting on Monday, current week included) and an `estimates` summary.
- The dashboard renders them with the existing `ColumnChart`.

**Tech Stack:** Express 5, Mongoose 9, Zod 4, Vitest + supertest; React 19, TanStack Query, Tailwind v4.

**Spec:** `docs/superpowers/specs/2027-01-01-team-features-design.md` §5 (Estimates and velocity).

## Global Constraints

- "`points` on the task: one of 1, 2, 3, 5, 8, 13, or empty."
- "Set in the task panel and the create dialog; shown on cards and in the list view." There is no create dialog today, only title-only quick add (ruling below). The list view is feature 7 and will use `task.points`.
- "Column headers on the board show the points total when any task has points."
- "Dashboard: a 'Velocity' card showing points completed per week for the last 8 weeks (by `completedAt`), plus per sprint when sprints exist. Empty state explains how to start estimating." Sprints don't exist yet; the per-sprint part lands with feature 6.
- Visibility does not change. Insights keep their current org and project scoping.

## Rulings made while planning

- Quick add stays title-only, as it is for priority today; points are set in the task panel. When a create dialog exists, it gets the same points picker.
- Weeks are Monday-to-Sunday in UTC, matching the dashboard's existing UTC days. The current, partial week is the last bar.
- Both seed scripts give most tasks points, so the demo's Velocity card isn't empty.

## Review Focus

1. Sending `points: 4`, `"5"`, `0` or `-1` is rejected with a 400 naming the allowed values; `null` clears the estimate.
2. A task completed, reopened and completed again counts once, in the week of its latest `completedAt`; a reopened task counts nowhere.
3. A completed task without points adds nothing to velocity but doesn't break it; a scope where no task has ever had points shows the empty state.
4. Tasks completed more than 8 weeks ago are left out. A task completed on a Sunday 23:59 UTC lands in that week, not the next.
5. Changing the estimate records exactly one history line ("changed the estimate from 3 to 5 points"), and setting the same value records none.

---

### Task 1: Server: points on tasks, history, velocity

**Files:**
- Modify: `backend/src/models/task.model.ts`:
  - `export const TASK_POINTS = [1, 2, 3, 5, 8, 13] as const`
  - `points: { type: Number, enum: TASK_POINTS, default: null }`
- Modify: `backend/src/validators/task.validators.ts`:
  - `points` is a union of the six literals
  - create: `.nullish()`; update: `.nullable().optional()`
  - error message `Points must be one of: 1, 2, 3, 5, 8, 13`
- Modify: `backend/src/controllers/task.controller.ts`:
  - create and update set `points`
  - `taskToPublic` adds `points: number | null`
  - `snapshot` adds `points`
- Modify: `backend/src/models/activity.model.ts` (add `'points'`)
- Modify: `backend/src/utils/activity.ts`:
  - `TaskSnapshot.points: number | null`
  - `taskChanges` pushes `{ type: 'points', from: '3' | null, to: '5' | null }`
- Modify: `backend/src/controllers/insights.controller.ts`, which adds:
  - `velocity: { weekStart: string /* YYYY-MM-DD, a Monday */; points: number; tasks: number }[]`, 8 entries, oldest first, where `tasks` is the completed estimated tasks
  - `estimates: { everEstimated: boolean; openPoints: number; openEstimated: number; openTotal: number }`
  - export `VELOCITY_WEEKS = 8`
- Modify: `backend/scripts/seed.ts` and `backend/scripts/seed-large.ts`: give most tasks points, deterministically, from the scale
- Test: `backend/tests/estimates.test.ts`

**Interfaces:**
- Produces:
  - the task wire field `points: 1|2|3|5|8|13|null`
  - the activity type `'points'`, with `from`/`to` as the numbers as strings, or null
  - the insights fields `velocity` and `estimates` above

- [ ] **Step 1: Write the failing tests** in `backend/tests/estimates.test.ts`, with the org, project and member setup as in `checklist.test.ts`:
  - 'sets, changes and clears points'
    - create with `points: 3`: the response has 3
    - PATCH `points: 5`: 5
    - PATCH `points: null`: null
  - 'rejects points outside the scale'
    - `4`, `"5"`, `0` and `-1` each give 400
    - the message includes `1, 2, 3, 5, 8, 13`
  - 'records one history line per real change'
    - PATCH 3 then 5 then 5: the `points` activity entries are `[{from:null,to:'3'},{from:'3',to:'5'}]`
  - 'velocity sums points of tasks completed per week'
    - Fix "now" with `vi.useFakeTimers({ now: new Date('2027-01-13T12:00:00Z'), toFake: ['Date'] })` (a Wednesday). Week starts are Mondays: 2027-01-11 is the current week, and 2026-11-23 is the oldest of 8.
    - Create tasks and set `status`/`completedAt` directly with `TaskModel.updateOne`:
      - 5 points completed 2027-01-12: current week
      - 3 points completed 2027-01-10T23:59Z, a Sunday: the week of 2027-01-04
      - 8 points completed 2026-11-01: older than 8 weeks, left out
      - a task with no points, completed 2027-01-12
      - 2 points, reopened (status `todo`, `completedAt` null)
    - `velocity` has 8 entries; the first `weekStart` is `'2026-11-23'` and the last is `'2027-01-11'`
    - the last entry is `{points: 5, tasks: 1}`; the one for `'2027-01-04'` is `{points: 3, tasks: 1}`; all others are 0
    - `estimates.everEstimated === true`
    - `openPoints === 2`, `openEstimated === 1`, `openTotal === 1`
  - 'a project without estimates reports everEstimated false'

- [ ] **Step 2: Run and watch them fail**
  Run: `cd backend && MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npx vitest run tests/estimates.test.ts`
  Expected: FAIL (`points` is stripped or rejected, and there's no `velocity`).

- [ ] **Step 3: Implement.** Velocity is one aggregate:
  - match the scope with `status: 'completed'`, `points: {$ne: null}`, and `completedAt >= first Monday 00:00Z`
  - group by `$dateTrunc: {date: '$completedAt', unit: 'week', startOfWeek: 'monday', timezone: 'UTC'}`
  - sum points and count tasks
  - fill missing weeks with zeros
  - `estimates` comes from one more aggregate over the scope

- [ ] **Step 4: Run the new tests, then the full suite**
  Run: `cd backend && MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npx vitest run`
  Expected: all pass.

- [ ] **Step 5: Commit** "Estimates: points on tasks, history and velocity numbers"

### Task 2: Frontend: points picker, badges, column totals, Velocity card

**Files:**
- Modify: `frontend/src/types/task.ts`:
  - `TASK_POINTS`, `TaskPoints`
  - `Task.points`, `UpdateTaskInput.points`, `CreateTaskInput.points`
  - activity type `'points'`
  - insights `velocity`, `estimates`
- Modify: `frontend/src/lib/activity.ts` with these sentences:
  - `set the estimate to 5 points`
  - `changed the estimate from 3 to 5 points`
  - `cleared the estimate`
  - 1 point is singular
- Modify: `frontend/src/components/board/TaskDetailsSheet.tsx`:
  - an "Estimate" row under Priority: a Select with "No estimate" plus the six values ("1 point", "2 points", …)
  - `id="task-points"`, saved with `save({ points })`
- Modify: `frontend/src/components/board/TaskCard.tsx`: when `points` is set, a small badge with the number and aria-label "5 points" (singular for 1)
- Modify: `frontend/src/components/board/BoardColumn.tsx`: when any task in the column has points, `· 21 pts` after the count, with sr-only text " points"
  - it stays inside the `h2` after the count, so the existing `^Label ` selectors still match
- Modify: `frontend/src/components/charts/Charts.tsx`: `ColumnChart` takes an optional `ariaLabel` (default "Tasks by status")
- Modify: `frontend/src/components/charts/DashboardInsights.tsx`, a third row:
  - "Velocity", `lg:col-span-2`:
    - `ColumnChart` of the 8 weeks, with labels like "11 Jan" and the primary colour; the current week is labelled "This week"
    - description: "Story points completed per week. Average N over the last 8 weeks."
    - empty state when `!everEstimated`: "Give tasks an estimate in the task panel (1–13 points) and completed work shows up here each week."
  - "Estimates":
    - open points total, large
    - "X of Y open tasks estimated", with a `Gauge` or a thin bar
    - empty state when there are no open tasks
- Modify: `frontend/src/mocks/handlers.ts`: `points: null` on mock tasks; `velocity` and `estimates` on mock insights

**Interfaces:**
- Consumes: the Task 1 wire fields.

- [ ] **Step 1: Write the browser check** `scratchpad/e2e/estimates.mjs`, as Ritesh (plus Priya for live), then run it and watch it fail (no Estimate field yet):
  - in WEB-4's panel, choosing "5 points" under Estimate makes the card show a badge labelled "5 points"
  - the history says "changed the estimate" or "set the estimate to 5 points"
  - the column heading shows a points total that grows by 5
  - Priya's board shows the new badge live
  - "No estimate" clears the badge
  - the dashboard has a "Velocity" card with 8 columns, and the last is labelled "This week"
  - phone width: the panel and dashboard have no sideways overflow
- [ ] **Step 2: Implement** the files above.
- [ ] **Step 3: Verify.** Run: `cd frontend && npx tsc --noEmit -p tsconfig.app.json && npm run build`, plus the browser check. Expected: clean, and every check PASS. Take desktop and phone screenshots of the panel and dashboard, dark and light.
- [ ] **Step 4: Commit** "Estimates: points in the task panel, on cards and column totals, and a Velocity card"
