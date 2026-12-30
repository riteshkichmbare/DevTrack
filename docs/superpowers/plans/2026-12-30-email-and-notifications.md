# Email and Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real email through Brevo (SMTP or web API) and in-app notifications with per-type email preferences.

**Architecture:** `utils/mailer.ts` picks a transport (Brevo API, SMTP, console). `utils/notify.ts` saves notifications and emails them in the background; controllers call it after their main work and never await failures. A `/notifications` router serves the bell and the preferences; the frontend adds a bell popover and a Profile settings card.

**Tech Stack:** Express 5, Mongoose 9, Zod 4, nodemailer, global fetch; React 19, TanStack Query, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-30-email-and-notifications-design.md`

## Global Constraints
- No new npm dependencies.
- Transport order: `BREVO_API_KEY` → Brevo API (`POST https://api.brevo.com/v3/smtp/email`, header `api-key`); `SMTP_HOST` → SMTP; else console log (silent in tests).
- Email defaults: assigned on, comments on, statusChanges off, pullRequests off, projectAdded off.
- Never notify the actor. A notification or email failure never fails the request.
- Notifications kept 90 days (TTL index on createdAt).
- Invitation notifications carry no invitation link (tokens are stored hashed).

## Review Focus
- Self-assignment / commenting on your own task → no notification (Task 2 tests).
- Reassigning to the same person, or a status "change" to the same status → no notification (Task 2).
- Assignee and creator are the same person on a comment → one notification, not two (Task 2).
- Another user's notification id in mark-read → 404, nothing changed (Task 1).
- The mailer throwing (SMTP down) → the task update still answers 200 (Task 2).

---

### Task 1: Mailer transports, Notification model, notify(), API
**Files:** modify `backend/src/config/env.ts`, `backend/.env.example`, `backend/src/utils/mailer.ts`, `backend/src/models/user.model.ts`, `backend/src/utils/emailTemplates.ts`, `backend/src/routes/index.ts`; create `backend/src/models/notification.model.ts`, `backend/src/utils/notify.ts`, `backend/src/controllers/notification.controller.ts`, `backend/src/routes/notification.routes.ts`; test `backend/tests/notifications.test.ts`.

**Produces:**
- `NOTIFICATION_TYPES = ['task_assigned','task_commented','task_status_changed','pr_merged','pr_changes_requested','invited_to_org','added_to_project']`
- `EMAIL_PREFERENCE_FOR: Record<NotificationType, EmailPreferenceKey | null>` (invited_to_org → null: no notification email, the invitation email covers it)
- `notify(input: { type; recipients: (Types.ObjectId|string)[]; actor?: UserDocument | null; organization; task?: TaskDocument; project?: ProjectDocument; data?: {...} }): Promise<void>` — never throws
- Routes: `GET /notifications?before=<id>&limit=` → `{ notifications, unreadCount, nextCursor }`; `GET /notifications/unread-count` → `{ unreadCount }`; `POST /notifications/:id/read`; `POST /notifications/read-all` → `{ updated }`; `GET|PATCH /notifications/settings` → `{ email: {assigned, comments, statusChanges, pullRequests, projectAdded} }`
- [ ] Tests: list/unread/mark/read-all/settings; other user's id → 404; mailer picks Brevo when `BREVO_API_KEY` set (spy `fetch`), sends to recipients with the preference on only.
- [ ] Implement; run tests; commit.

### Task 2: Hook the events in
**Files:** modify `task.controller.ts` (create, update, move), `comment.controller.ts` (create), `project.controller.ts` (create, add member), `invitation.controller.ts` (create), `utils/githubEvents.ts` (PR merged, changes requested); test `backend/tests/notificationEvents.test.ts`.
- [ ] Tests per event + the Review Focus cases; full suite still passes.
- [ ] Implement; commit.

### Task 3: Bell and settings in the app
**Files:** create `frontend/src/types/notification.ts`, `services/notifications.ts`, `hooks/useNotifications.ts`, `components/NotificationBell.tsx`, `components/EmailNotificationsCard.tsx`; modify `layouts/AppLayout.tsx`, `pages/ProfileSettingsPage.tsx`.
- [ ] Bell with unread badge (refetch every 30s and on focus), popover list (newest 20), click marks read and navigates to `link`, "Mark all as read"; Profile card with five switches (checkboxes) saved on change.
- [ ] Typecheck, build, browser check against a seeded backend; commit; update `docs/api.md`.
