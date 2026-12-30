# Real email and notifications

## Why
Emails are only printed in the backend terminal, and nothing tells people when work that concerns them
changes. People should hear about invitations, assignments and comments without having to open the board.

## Goals
- Real email through Brevo (free plan: 300 emails a day, a verified sender address, no domain needed).
  SMTP locally; Brevo's web API when deployed, because Render's free tier blocks SMTP ports
  (465 and 587) since September 2025. The settings choose which; the code is the same.
- In-app notifications: a bell in the top bar with an unread count, a list of recent notifications,
  click to open the task, "Mark all as read".
- Events:
  - you're assigned a task (on create or reassignment)
  - someone comments on a task you're assigned to or created
  - a task you're assigned to changes status
  - a pull request linked to your task is merged, or gets "changes requested"
  - you're invited to an organization (only if you already have an account) or added to a project
  Nobody is notified about their own action.
- Email for the same events. On by default: assignments, comments. Off by default: status changes,
  pull requests, added to project. Each person turns email types on or off in Profile settings.
  In-app notifications are always on. The invitation email itself is always sent (it is the invite).

## Non-goals
- "Due soon" / "overdue" reminders (need a scheduled job; later, with the Month 2 sync job).
- Live push (websockets). The bell refreshes every 30 seconds and when the window regains focus.

## Anti-goals
- A failed email or notification breaking the action that caused it (assigning, commenting...).
- Emails to people who turned them off, or about their own actions.
- Storing invitation tokens in notifications: invitation tokens are only stored hashed, so the in-app
  invitation notification points to the invitation email instead of carrying the link.

## Approaches
- **Brevo with SMTP locally and its web API when deployed (chosen).** Works on Render's free tier.
- SMTP only (e.g. Gmail app password): simplest, but stops working once deployed on Render free.
- Web API only: works everywhere, but the user asked for SMTP and it is handy for local testing.

## Design
- Email transport: `BREVO_API_KEY` set → Brevo web API; else `SMTP_HOST` set → SMTP; else printed to the
  console (as today). Sender from `EMAIL_FROM` ("Name <address>").
- `Notification` model: recipient, organization, type, actor, task, project, a few display fields
  (task key and title, project and organization name, status, PR number and title), link, readAt,
  createdAt. Kept 90 days.
- `notify(...)` helper: removes the actor and duplicates, saves the notifications, emails those who have
  that email type on, and never throws.
- Email preferences on the user (`emailNotifications`): assigned, comments, statusChanges, pullRequests,
  projectAdded.
- API: list (newest first, paged) with the unread count, unread count alone, mark one read, mark all read,
  get and update email preferences.
- Frontend: bell + popover in the top bar; "Email notifications" card in Profile settings.

## Left to the builder
Wording, page size, styling, exact endpoint paths.
