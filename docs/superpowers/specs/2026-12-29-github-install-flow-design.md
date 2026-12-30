# GitHub install flow (Person A, Month 2)

## Why
Webhooks and saving PRs and commits work, but an organization can only be connected to its GitHub
installation with a developer script. Owners and admins need a "Connect GitHub" button that works
safely. Person B's repository pages and the sync job also need a client that can call GitHub's API.

## Goals
- An owner or admin clicks "Connect GitHub" in organization settings, installs the DevTrack GitHub App
  and comes back connected, with the installation's repositories saved.
- The backend proves the user really has access to the installation (GitHub user authorization during
  installation), so nobody can claim someone else's installation by editing `installation_id`.
- API to see the connection and its repositories, and to disconnect.
- A small GitHub client (app JWT, cached installation tokens) reusable by later features.

## Non-goals
- Repository and PR pages, activity timeline, scheduled sync job (Person B, Month 2).
- Uninstalling the app on GitHub from DevTrack (disconnecting only unlinks it in DevTrack).

## Anti-goals
- Letting an installation be taken over by another organization.
- Printing or storing GitHub user tokens. The user token is used once and thrown away.

## Approaches
- **A. GitHub user confirmation (chosen).** Turn on "Request user authorization (OAuth) during
  installation". GitHub then returns a `code` with the installation id; the backend swaps it for a
  user token and checks the installation is in `GET /user/installations`. Needs a client id and secret.
- **B. Signed state + first claim.** No extra setup, but an unconnected installation could be claimed
  by anyone who learns its id. Rejected for that reason.

## Design
- `POST /organizations/:orgId/github/install` (admin+) returns `{ url }`: the app's install page with a
  signed, 15-minute `state` (orgId, userId). 503 `GITHUB_NOT_CONFIGURED` without the GitHub settings.
- `GET /github/callback?code&installation_id&setup_action&state` (GitHub redirects the browser here):
  checks the state signature, that the logged-in user is the one who started, that they are still an
  admin or owner, then the user's access to the installation. It refuses an installation connected to
  another organization. It saves the installation and its repositories and redirects to organization
  settings with `?github=connected`, or `?github_error=<code>`. `setup_action=request` (the GitHub org
  admin must approve) redirects with `?github=requested`.
- `GET /organizations/:orgId/github` (members): `{ configured, installations, repositories }`.
- `DELETE /organizations/:orgId/github/installations/:installationId` (admin+): unlinks the installation
  and its repositories. Saved commits, PRs and task links are kept.
- New settings `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`. The callback URL in the GitHub App is
  `<frontend origin>/api/v1/github/callback` in development (through the Vite proxy, so the login cookie
  is sent) and the backend URL in production.
- Frontend: a GitHub card on the organization settings page (connect, list, disconnect, result message).
- `scripts/github-connect.ts` stays as a development tool.

## Left to the builder
Error codes, page sizes, token cache details, card layout.
