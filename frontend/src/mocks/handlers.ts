import { bypass, delay, http, HttpResponse } from 'msw';
import { mockDb } from './db';
import { canManageOrg } from '@/lib/permissions';
import type { User } from '@/types/auth';

/**
 * Fake responses for the organization API (docs/api.md, "Organizations (proposed, Week 2)").
 * Only these routes are mocked; every other request (auth, health) goes to the real backend.
 * Delete a handler once Person A's real endpoint exists.
 */
const API = '/api/v1';

const ok = <T>(data: T, status = 200) => HttpResponse.json({ success: true, data }, { status });
const fail = (status: number, code: string, message: string, details?: unknown) =>
  HttpResponse.json({ success: false, error: { code, message, ...(details ? { details } : {}) } }, { status });

const notFound = () => fail(404, 'NOT_FOUND', 'Organization not found');

/** Same rules as the proposed backend: 2–60 characters after trimming. */
function validateName(body: unknown, max: number, label: string) {
  const name = typeof (body as { name?: unknown })?.name === 'string' ? (body as { name: string }).name.trim() : '';
  if (name.length < 2) return { error: `${label} must be at least 2 characters` };
  if (name.length > max) return { error: `${label} must be at most ${max} characters` };
  return { name };
}

const validationError = (message: string) =>
  fail(400, 'VALIDATION_ERROR', 'Invalid input', [{ path: ['name'], message }]);

/** Reads the real logged-in user from the backend, so mocked routes still require login. */
async function currentUser(): Promise<User | null> {
  const res = await fetch(bypass(new Request(`${API}/auth/me`, { credentials: 'include' })));
  if (!res.ok) return null;
  const body = (await res.json()) as { data: { user: User } };
  return body.data.user;
}

const unauthorized = () => fail(401, 'UNAUTHORIZED', 'Authentication required');

export const handlers = [
  http.get(`${API}/organizations`, async () => {
    await delay(250);
    const user = await currentUser();
    if (!user) return unauthorized();
    return ok({ organizations: mockDb.list(user.id) });
  }),

  http.post(`${API}/organizations`, async ({ request }) => {
    await delay(400);
    const user = await currentUser();
    if (!user) return unauthorized();
    const result = validateName(await request.json().catch(() => null), 60, 'Organization name');
    if ('error' in result) return validationError(result.error!);
    return ok({ organization: mockDb.create(user.id, result.name) }, 201);
  }),

  http.get(`${API}/organizations/:orgId`, async ({ params }) => {
    await delay(200);
    const user = await currentUser();
    if (!user) return unauthorized();
    const org = mockDb.get(user.id, String(params.orgId));
    return org ? ok({ organization: org }) : notFound();
  }),

  http.patch(`${API}/organizations/:orgId`, async ({ params, request }) => {
    await delay(400);
    const user = await currentUser();
    if (!user) return unauthorized();
    const org = mockDb.get(user.id, String(params.orgId));
    if (!org) return notFound();
    if (!canManageOrg(org.role)) return fail(403, 'FORBIDDEN', 'You do not have permission to do this');
    const result = validateName(await request.json().catch(() => null), 60, 'Organization name');
    if ('error' in result) return validationError(result.error!);
    return ok({ organization: mockDb.rename(user.id, org.id, result.name) });
  }),

  http.patch(`${API}/auth/me`, async ({ request }) => {
    await delay(400);
    const user = await currentUser();
    if (!user) return unauthorized();
    const result = validateName(await request.json().catch(() => null), 50, 'Name');
    if ('error' in result) return validationError(result.error!);
    // Not saved anywhere: the real backend persists it. A refresh shows the old name again.
    return ok({ user: { ...user, name: result.name } });
  }),
];
