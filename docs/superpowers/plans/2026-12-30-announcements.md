# Announcements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owners, admins and project managers send an announcement to a whole organization or project team, delivered under the bell and by email.

**Architecture:** An `Announcement` record plus a new notification type `announcement`. `notify()` gets an optional `buildEmail` so the email carries the full message, "<name> via DevTrack" and Reply-To. Two POST routes; a shared dialog on the Members and project pages.

**Tech Stack:** Express 5, Mongoose 9, Zod 4, nodemailer; React 19, TanStack Query, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-30-announcements-design.md`

## Global Constraints
- Subject 1–150 characters, message 1–5,000 (trimmed). 5 per sender per hour → 429 `TOO_MANY_ANNOUNCEMENTS`.
- Email preference key `announcements`, default on.
- Sending address stays `EMAIL_FROM`; only the display name and Reply-To change.

## Review Focus
- A developer posting to the organization, or a PM who doesn't lead the project → 403 (Task 1 test).
- An archived project → 400, nothing sent (Task 1).
- The sender is excluded; members of other organizations or other projects get nothing (Task 1).
- A sender name with quotes or angle brackets doesn't break the From header (Task 1, mailer test).
- The 6th announcement in an hour → 429 (Task 1).

---

### Task 1: Backend
**Files:** create `backend/src/models/announcement.model.ts`, `backend/src/controllers/announcement.controller.ts`, `backend/tests/announcements.test.ts`; modify `models/notification.model.ts` (type), `models/user.model.ts` (pref), `utils/notify.ts` (pref map, message, `buildEmail`), `utils/mailer.ts` (`fromName`, `replyTo`), `utils/emailTemplates.ts` (`announcementEmail`), `controllers/notification.controller.ts` (pref list follows EMAIL_PREFERENCES), `routes/organization.routes.ts`, `routes/project.routes.ts`.
**Produces:** `POST /organizations/:orgId/announcements`, `POST /organizations/:orgId/projects/:projectId/announcements` → `201 { announcement: { id, subject, recipientCount } }`; settings `email.announcements`.
- [ ] Tests (above + happy paths, email has full body, fromName "Olivia via DevTrack", replyTo author email; pref off → no email but notification).
- [ ] Implement; full suite passes; commit.

### Task 2: Frontend
**Files:** create `frontend/src/components/SendAnnouncementDialog.tsx`, `services/announcements.ts`; modify `pages/MembersPage.tsx`, `pages/ProjectDetailPage.tsx`, `types/notification.ts`, `components/EmailNotificationsCard.tsx`, `docs/api.md`.
- [ ] Dialog: subject, message, character counts, send → toast "Sent to N people"; errors shown in the dialog. Button: Members page (owners/admins), project page (`project.canManage` and not archived).
- [ ] Typecheck, build, browser check; commit.
