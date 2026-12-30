# GitHub Install Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owners and admins connect their organization to the DevTrack GitHub App from organization settings, with GitHub confirming the user's access to the installation.

**Architecture:** A small GitHub client (`utils/githubApi.ts`, wrapped in an object so tests can spy on it) handles the app JWT, cached installation tokens and the user-authorization checks. A new controller (`github.controller.ts`) adds the install URL, callback, status and disconnect handlers. The callback reuses the repository saving in `utils/githubEvents.ts`. The frontend gets a GitHub card on the organization settings page.

**Tech Stack:** Express 5, Mongoose 9, Zod 4, jsonwebtoken (RS256 for the app, HS256 for state), global `fetch`, Vitest + Supertest; React 19, TanStack Query, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-29-github-install-flow-design.md`

## Global Constraints
- No new npm dependencies.
- Never log or store GitHub user tokens, installation tokens or the private key.
- Response format `{success,data}` / `{success:false,error:{code,message}}`; owner/admin checks use `requireRole('admin')`.
- New env vars `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (optional; missing settings → 503 `GITHUB_NOT_CONFIGURED`).
- Callback redirects go to `${CLIENT_URL}/app/o/<orgId>/settings?github=connected|requested` or `?github_error=<code>`.

## Review Focus
- Edited `installation_id` the user can't access → `github_error=forbidden_installation`, nothing saved (test in Task 2).
- Installation already connected to another organization → `github_error=already_connected` (Task 2).
- Callback opened by a different logged-in user than the one who started, or a demoted user → error, nothing saved (Task 2).
- Expired or tampered state → redirect to `${CLIENT_URL}/app?github_error=invalid_state` (no trusted org id), nothing saved (Task 2).
- OAuth during installation not enabled in the app (no `code`) → `github_error=unverified` (Task 2).

---

### Task 1: GitHub client

**Files:** Create `backend/src/utils/githubApi.ts`; modify `backend/src/config/env.ts`, `backend/.env.example`.

**Interfaces — Produces:**
- `isGithubAppConfigured(): boolean` (app id, slug, private key, client id, client secret all set)
- `githubApi.installUrl(state: string): string` → `https://github.com/apps/<slug>/installations/new?state=…`
- `githubApi.exchangeCode(code: string): Promise<string>` (user token)
- `githubApi.userCanAccessInstallation(userToken: string, installationId: number): Promise<boolean>` (pages `/user/installations`, 100 per page, max 10 pages)
- `githubApi.getInstallation(id: number): Promise<{ id; account: {id; login; type} | null; repository_selection }>`
- `githubApi.listInstallationRepositories(id: number): Promise<RepositoryPayload[]>` (max 10 pages)
- Private: `createAppJwt()` (RS256, iat −60s, exp +9min, iss app id), `getInstallationToken(id)` cached until 5 min before expiry.

- [ ] Add env vars; implement; check live against the real app with a scratch script (`getInstallation(198817391)`, repository count = 3); typecheck.

### Task 2: Install, callback, status, disconnect

**Files:** Modify `backend/src/controllers/github.controller.ts`, `backend/src/routes/organization.routes.ts`, `backend/src/routes/index.ts`, `backend/src/utils/githubEvents.ts` (export `saveRepositories`), `docs/api.md`. Test: `backend/tests/githubInstall.test.ts`.

**Interfaces — Consumes:** Task 1. **Produces:** routes
- `POST /organizations/:orgId/github/install` (admin) → `{ url }`
- `GET /github/callback` (redirects)
- `GET /organizations/:orgId/github` → `{ configured, installations: [{installationId, account, status, repositorySelection}], repositories: [{id, name, fullName, private, htmlUrl, defaultBranch, installationId}] }`
- `DELETE /organizations/:orgId/github/installations/:installationId` (admin) → `{ disconnected: true }`

- [ ] Write failing tests (githubApi methods replaced with `vi.spyOn`): install URL carries a state; developer gets 403; 503 when not configured; happy-path callback saves installation + repositories and redirects `?github=connected`; the five Review Focus cases; `setup_action=request` → `?github=requested`; status lists only this org's data; disconnect unlinks installation and repos and keeps commits; outsider gets 404.
- [ ] Implement; run `npm test -w backend`; all pass; typecheck; commit.

### Task 3: Settings card

**Files:** Create `frontend/src/services/github.ts`, `frontend/src/hooks/useGithub.ts`, `frontend/src/components/GithubConnectionCard.tsx`, `frontend/src/types/github.ts`; modify `frontend/src/pages/OrgSettingsPage.tsx`.

- [ ] Card shows connected accounts and repositories, "Connect GitHub" (admin; navigates to the URL from the API), "Disconnect" with confirm, "not configured" note on 503, and a toast for `?github=` / `?github_error=` that then clears the query.
- [ ] Frontend typecheck and build pass; check in a browser against a seeded backend with mocked status; commit.
