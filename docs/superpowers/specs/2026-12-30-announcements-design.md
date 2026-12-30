# Announcements

## Why
Owners, admins and project managers need to tell a whole organization or a whole project team something
("the release moved to Friday"), and have it reach everyone in the app and by email.

## Goals
- "Send announcement" on the Members page (whole organization) and on a project's page (its team).
- Who can send: owners and admins to the organization; to a project, whoever manages it (owners, admins,
  and the project manager who leads it). Archived projects: no announcements.
- The sender writes a subject (up to 150 characters) and a message (up to 5,000).
- Every member of the organization or project except the sender gets a notification under the bell and an
  email. A new "Announcements" box in Profile settings (on by default) turns the email off.
- Email sender shown as "<name> via DevTrack" with Reply-To the sender's email; the sending address stays
  EMAIL_FROM. Works over SMTP and Brevo's web API.
- Limit: 5 announcements per sender per hour (429 after that), to protect the team and Gmail's daily limit.

## Non-goals
- A history page of past announcements; editing or deleting a sent announcement; attachments; formatting.

## Anti-goals
- Faking the sender's address (Gmail rewrites it, and spam filters flag it).
- Reaching anyone outside the chosen organization or project.

## Approaches
- **Notification of type `announcement` + email built from the full message (chosen):** reuses the bell,
  preferences and mailer.
- A separate announcements feed page: more to build, not asked for.

## Design
- `Announcement` record (organization, project or null, author, subject, body, recipient count) for the
  rate limit and a record of what was sent.
- `POST /organizations/:orgId/announcements` and `POST /organizations/:orgId/projects/:projectId/announcements`
  → `201 { announcement: { id, subject, recipientCount } }`.
- `notify()` takes an optional email builder so the announcement email carries the whole message, the
  sender name and Reply-To. `EmailMessage` gains optional `fromName` and `replyTo`.
- Bell text: "Priya Mehta announced to Website: Release moved to Friday" with the start of the message.
  Clicking opens the project (project announcements) or the dashboard (organization announcements).

## Left to the builder
Dialog layout, exact wording, the email layout.
