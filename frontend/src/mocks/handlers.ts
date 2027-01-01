import { bypass, delay, http, HttpResponse } from 'msw';
import { fakeId, mockDb, type StoredComment, type StoredTask } from './db';
import { completedThisWeek, isOverdue, POSITION_STEP } from '@/lib/tasks';
import type { User } from '@/types/auth';
import type { Organization } from '@/types/organization';
import type { Project, ProjectPerson } from '@/types/project';
import { TASK_PRIORITIES, TASK_STATUSES, type Task, type TaskComment } from '@/types/task';

/**
 * Fake responses for the task API (docs/api.md, "Tasks (proposed, Week 4)").
 * Only task routes are mocked. Login, organizations, members and projects go to the REAL backend,
 * and the handlers read them from it, so permissions and "not found" behave like the real thing.
 * Delete this file once Person A's tasks endpoints exist.
 */
const API = '/api/v1';
const MIN_GAP = 0.001;

const ok = <T>(data: T, status = 200) => HttpResponse.json({ success: true, data }, { status });
const fail = (status: number, code: string, message: string, details?: unknown) =>
  HttpResponse.json({ success: false, error: { code, message, ...(details ? { details } : {}) } }, { status });
const invalid = (field: string, message: string) =>
  fail(400, 'VALIDATION_ERROR', 'Invalid input', [{ path: [field], message }]);
const taskNotFound = () => fail(404, 'NOT_FOUND', 'Task not found');

/** GET from the real backend (with the login cookie). Returns the data, or the error response to pass on. */
async function real<T>(path: string): Promise<{ data: T } | { response: Response }> {
  const res = await fetch(bypass(new Request(`${API}${path}`, { credentials: 'include' })));
  if (!res.ok) return { response: new Response(await res.text(), { status: res.status, headers: res.headers }) };
  const body = (await res.json()) as { data: T };
  return { data: body.data };
}

type Context = { user: User; org: Organization; project: Project };

/** Logged-in user, their organization (with role) and the project; or the real backend's error. */
async function loadContext(orgId: string, projectId: string): Promise<Context | Response> {
  const me = await real<{ user: User }>('/auth/me');
  if ('response' in me) return me.response;
  const org = await real<{ organization: Organization }>(`/organizations/${orgId}`);
  if ('response' in org) return org.response;
  const project = await real<{ project: Project }>(`/organizations/${orgId}/projects/${projectId}`);
  if ('response' in project) return project.response;
  return { user: me.data.user, org: org.data.organization, project: project.data.project };
}

function canEdit({ user, org, project }: Context): boolean {
  return org.role === 'owner' || org.role === 'admin' || project.members.some((m) => m.userId === user.id);
}

/** Problems that stop any change: archived project, or not allowed. */
function writeBlocked(ctx: Context): Response | null {
  if (ctx.project.status === 'archived') return fail(409, 'PROJECT_ARCHIVED', 'This project is archived. Restore it first.');
  if (!canEdit(ctx)) return fail(403, 'FORBIDDEN', 'Only project members can change its tasks');
  return null;
}

function person(project: Project, userId: string | null): ProjectPerson | null {
  const m = project.members.find((member) => member.userId === userId);
  return m ? { userId: m.userId, name: m.name, email: m.email, avatarUrl: m.avatarUrl } : null;
}

function toTask(t: StoredTask, ctx: Context): Task {
  return {
    id: t.id,
    projectId: t.projectId,
    key: `${ctx.project.key}-${t.number}`,
    number: t.number,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    points: null,
    position: t.position,
    assignee: person(ctx.project, t.assigneeId),
    dueDate: t.dueDate,
    labels: t.labels,
    createdBy: t.createdBy,
    commentCount: mockDb.comments(t.id).length,
    checklist: [],
    completedAt: t.completedAt,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    canDelete: t.createdBy.userId === ctx.user.id || ctx.project.canManage,
  };
}

function toComment(c: StoredComment, ctx: Context, author?: User): TaskComment {
  const who = person(ctx.project, c.authorId) ??
    (author ? { userId: author.id, name: author.name, email: author.email, avatarUrl: author.avatarUrl ?? null } : null) ?? {
      userId: c.authorId,
      name: 'Former member',
      email: '',
      avatarUrl: null,
    };
  return { id: c.id, taskId: c.taskId, author: who, body: c.body, createdAt: c.createdAt };
}

/** Validates the task fields of a POST or PATCH body. Returns the clean changes or an error response. */
function readTaskFields(body: Record<string, unknown>, ctx: Context, creating: boolean): Partial<StoredTask> | Response {
  const out: Partial<StoredTask> = {};
  if (creating || 'title' in body) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return invalid('title', 'Title is required');
    if (title.length > 200) return invalid('title', 'Title must be at most 200 characters');
    out.title = title;
  }
  if ('description' in body) {
    if (typeof body.description !== 'string' || body.description.length > 10_000) return invalid('description', 'Description is too long');
    out.description = body.description;
  }
  if ('status' in body) {
    if (!TASK_STATUSES.includes(body.status as never)) return invalid('status', 'Unknown status');
    out.status = body.status as StoredTask['status'];
  }
  if ('priority' in body) {
    if (!TASK_PRIORITIES.includes(body.priority as never)) return invalid('priority', 'Unknown priority');
    out.priority = body.priority as StoredTask['priority'];
  }
  if ('position' in body) {
    if (typeof body.position !== 'number' || !Number.isFinite(body.position) || body.position <= 0) return invalid('position', 'Invalid position');
    out.position = body.position;
  }
  if ('assigneeId' in body) {
    if (body.assigneeId !== null && !person(ctx.project, String(body.assigneeId))) {
      return invalid('assigneeId', 'The assignee must be a member of the project');
    }
    out.assigneeId = (body.assigneeId as string | null) ?? null;
  }
  if ('dueDate' in body) {
    if (body.dueDate !== null && !(typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate))) {
      return invalid('dueDate', 'Use a date like 2027-01-05');
    }
    out.dueDate = (body.dueDate as string | null) ?? null;
  }
  if ('labels' in body) {
    if (!Array.isArray(body.labels)) return invalid('labels', 'Labels must be a list');
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const raw of body.labels) {
      const label = String(raw).trim();
      if (!label || label.length > 30) return invalid('labels', 'Each label must be 1–30 characters');
      if (!seen.has(label.toLowerCase())) labels.push(label);
      seen.add(label.toLowerCase());
    }
    if (labels.length > 10) return invalid('labels', 'At most 10 labels');
    out.labels = labels;
  }
  return out;
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => null)) as unknown;
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/** The stored task, plus the context of its project. */
async function loadTask(orgId: string, taskId: string): Promise<{ task: StoredTask; ctx: Context } | Response> {
  const task = mockDb.task(orgId, taskId);
  if (!task) {
    // Still check login and membership first, so outsiders get the real 401/404.
    const org = await real(`/organizations/${orgId}`);
    return 'response' in org ? org.response : taskNotFound();
  }
  const ctx = await loadContext(orgId, task.projectId);
  return ctx instanceof Response ? ctx : { task, ctx };
}

export const handlers = [
  http.get(`${API}/organizations/:orgId/tasks/summary`, async ({ params }) => {
    await delay(300);
    const orgId = String(params.orgId);
    const me = await real<{ user: User }>('/auth/me');
    if ('response' in me) return me.response;
    const projects = await real<{ projects: Project[] }>(`/organizations/${orgId}/projects`);
    if ('response' in projects) return projects.response;

    const tasks = mockDb.tasksOfOrg(orgId);
    const count = (list: StoredTask[]) => ({
      open: list.filter((t) => t.status !== 'completed').length,
      overdue: list.filter((t) => isOverdue(t)).length,
      assignedToMe: list.filter((t) => t.status !== 'completed' && t.assigneeId === me.data.user.id).length,
      completedThisWeek: list.filter((t) => completedThisWeek(t)).length,
    });
    const byProject = projects.data.projects.map((p) => ({
      projectId: p.id,
      name: p.name,
      key: p.key,
      ...count(tasks.filter((t) => t.projectId === p.id)),
    }));
    const active = new Set(byProject.map((p) => p.projectId));
    return ok({ summary: { ...count(tasks.filter((t) => active.has(t.projectId))), byProject } });
  }),

  http.get(`${API}/organizations/:orgId/projects/:projectId/tasks`, async ({ params }) => {
    await delay(350);
    const ctx = await loadContext(String(params.orgId), String(params.projectId));
    if (ctx instanceof Response) return ctx;
    const order = (s: StoredTask['status']) => TASK_STATUSES.indexOf(s);
    const tasks = mockDb
      .tasksOfProject(ctx.project.id)
      .sort((a, b) => order(a.status) - order(b.status) || a.position - b.position)
      .map((t) => toTask(t, ctx));
    return ok({ tasks });
  }),

  http.post(`${API}/organizations/:orgId/projects/:projectId/tasks`, async ({ params, request }) => {
    await delay(300);
    const ctx = await loadContext(String(params.orgId), String(params.projectId));
    if (ctx instanceof Response) return ctx;
    const blocked = writeBlocked(ctx);
    if (blocked) return blocked;
    const fields = readTaskFields(await jsonBody(request), ctx, true);
    if (fields instanceof Response) return fields;

    const status = fields.status ?? 'todo';
    const column = mockDb.tasksOfProject(ctx.project.id).filter((t) => t.status === status);
    const now = new Date().toISOString();
    const task: StoredTask = {
      id: fakeId(),
      orgId: ctx.org.id,
      projectId: ctx.project.id,
      number: mockDb.nextNumber(ctx.project.id),
      title: fields.title!,
      description: fields.description ?? '',
      status,
      priority: fields.priority ?? 'medium',
      position: Math.max(0, ...column.map((t) => t.position)) + POSITION_STEP,
      assigneeId: fields.assigneeId ?? null,
      dueDate: fields.dueDate ?? null,
      labels: fields.labels ?? [],
      createdBy: { userId: ctx.user.id, name: ctx.user.name },
      completedAt: status === 'completed' ? now : null,
      createdAt: now,
      updatedAt: now,
    };
    mockDb.insertTask(task);
    return ok({ task: toTask(task, ctx) }, 201);
  }),

  http.get(`${API}/organizations/:orgId/tasks/:taskId`, async ({ params }) => {
    await delay(250);
    const loaded = await loadTask(String(params.orgId), String(params.taskId));
    if (loaded instanceof Response) return loaded;
    const comments = mockDb
      .comments(loaded.task.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => toComment(c, loaded.ctx, loaded.ctx.user));
    return ok({ task: toTask(loaded.task, loaded.ctx), comments });
  }),

  http.patch(`${API}/organizations/:orgId/tasks/:taskId`, async ({ params, request }) => {
    await delay(300);
    const loaded = await loadTask(String(params.orgId), String(params.taskId));
    if (loaded instanceof Response) return loaded;
    const { task, ctx } = loaded;
    const blocked = writeBlocked(ctx);
    if (blocked) return blocked;
    const body = await jsonBody(request);
    if (Object.keys(body).length === 0) return fail(400, 'VALIDATION_ERROR', 'Nothing to update');
    const changes = readTaskFields(body, ctx, false);
    if (changes instanceof Response) return changes;

    if (changes.status && changes.status !== task.status) {
      changes.completedAt = changes.status === 'completed' ? new Date().toISOString() : null;
    }
    const updated = mockDb.updateTask(task.id, changes);

    // Positions too close together: renumber the column (the client refetches the board).
    if (changes.position !== undefined) {
      const column = mockDb
        .tasksOfProject(updated.projectId)
        .filter((t) => t.status === updated.status)
        .sort((a, b) => a.position - b.position);
      if (column.some((t, i) => i > 0 && t.position - column[i - 1]!.position < MIN_GAP)) {
        mockDb.renumberColumn(updated.projectId, updated.status);
      }
    }
    return ok({ task: toTask(mockDb.task(ctx.org.id, task.id)!, ctx) });
  }),

  http.delete(`${API}/organizations/:orgId/tasks/:taskId`, async ({ params }) => {
    await delay(300);
    const loaded = await loadTask(String(params.orgId), String(params.taskId));
    if (loaded instanceof Response) return loaded;
    const { task, ctx } = loaded;
    if (ctx.project.status === 'archived') return fail(409, 'PROJECT_ARCHIVED', 'This project is archived. Restore it first.');
    if (!toTask(task, ctx).canDelete) return fail(403, 'FORBIDDEN', 'Only its creator or a project manager can delete this task');
    mockDb.deleteTask(task.id);
    return ok(null);
  }),

  http.post(`${API}/organizations/:orgId/tasks/:taskId/comments`, async ({ params, request }) => {
    await delay(300);
    const loaded = await loadTask(String(params.orgId), String(params.taskId));
    if (loaded instanceof Response) return loaded;
    const { task, ctx } = loaded;
    const blocked = writeBlocked(ctx);
    if (blocked) return blocked;
    const body = await jsonBody(request);
    const text = typeof body.body === 'string' ? body.body.trim() : '';
    if (!text) return invalid('body', 'Write a comment first');
    if (text.length > 5000) return invalid('body', 'Comments can be at most 5000 characters');
    const comment: StoredComment = { id: fakeId(), taskId: task.id, authorId: ctx.user.id, body: text, createdAt: new Date().toISOString() };
    mockDb.insertComment(comment);
    mockDb.updateTask(task.id, {});
    return ok({ comment: toComment(comment, ctx, ctx.user) }, 201);
  }),
];
