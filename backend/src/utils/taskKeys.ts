import type { Types } from 'mongoose';
import { ProjectModel } from '../models/project.model.js';
import { TaskModel } from '../models/task.model.js';
import { TaskLinkModel, type TaskLinkKind } from '../models/taskLink.model.js';
import { emitToProject } from '../realtime/io.js';
import { recordActivity } from './activity.js';

/**
 * A task key like WEB-12 inside free text: a project key (2-6 letters/digits, starting with a
 * letter, see utils/projectKey.ts), a dash and the task number. Case is ignored, because branch
 * names are usually lowercase ("web-12-fix-navbar"). Letters or digits right before or after the
 * key mean it is part of a longer word, so it does not count.
 */
const TASK_KEY_IN_TEXT = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,5})-(\d{1,7})(?![A-Za-z0-9])/g;

/** At most this many keys are taken from one commit or pull request. */
const MAX_KEYS = 50;

export type TaskKeyRef = { projectKey: string; number: number; key: string };

/** The distinct task keys mentioned in `texts`, uppercase, in order of appearance. */
export function extractTaskKeys(...texts: (string | null | undefined)[]): TaskKeyRef[] {
  const found = new Map<string, TaskKeyRef>();
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(TASK_KEY_IN_TEXT)) {
      const projectKey = match[1]!.toUpperCase();
      const number = Number(match[2]);
      const key = `${projectKey}-${number}`;
      if (number >= 1 && !found.has(key)) found.set(key, { projectKey, number, key });
      if (found.size >= MAX_KEYS) return [...found.values()];
    }
  }
  return [...found.values()];
}

/**
 * Links every task of `organization` mentioned in `texts` to a commit or pull request.
 * Keys of other organizations' projects, or of tasks that do not exist, are ignored.
 * Returns the keys that were linked (including links that already existed).
 */
export async function linkMentionedTasks(
  organization: Types.ObjectId,
  kind: TaskLinkKind,
  target: Types.ObjectId,
  texts: (string | null | undefined)[],
  /** How the commit or pull request reads in a task's history: "PR #12 Fix navbar", "commit a1b2c3d". */
  label?: string,
): Promise<string[]> {
  const refs = extractTaskKeys(...texts);
  if (refs.length === 0) return [];

  const projects = await ProjectModel.find({
    organization,
    key: { $in: [...new Set(refs.map((r) => r.projectKey))] },
  }).select('_id key');
  if (projects.length === 0) return [];

  const projectByKey = new Map(projects.map((p) => [p.key, p._id]));
  const wanted = refs.filter((r) => projectByKey.has(r.projectKey));
  const tasks = await TaskModel.find({
    organization,
    $or: wanted.map((r) => ({ project: projectByKey.get(r.projectKey), number: r.number })),
  }).select('_id project number');
  if (tasks.length === 0) return [];

  const written = await TaskLinkModel.bulkWrite(
    tasks.map((task) => ({
      updateOne: {
        filter: { task: task._id, kind, target },
        update: { $setOnInsert: { organization, project: task.project, task: task._id, kind, target } },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  // New links only (a pull request is re-checked on every event): one history line each.
  const inserted = new Set(Object.values(written.upsertedIds ?? {}).map(String));
  if (label && inserted.size > 0) {
    const newLinks = await TaskLinkModel.find({ _id: { $in: [...inserted] } }).select('task project');
    await recordActivity(
      newLinks.map((l) => ({ organization, project: l.project, task: l.task, actor: null, type: 'github_linked' as const, to: label })),
    );
  }

  // Anyone with those tasks open sees the new commit or pull request state.
  const idsByProject = new Map<string, string[]>();
  for (const task of tasks) idsByProject.set(String(task.project), [...(idsByProject.get(String(task.project)) ?? []), String(task._id)]);
  for (const [projectId, taskIds] of idsByProject) emitToProject(projectId, 'github:changed', { projectId, taskIds });

  const keyByProject = new Map(projects.map((p) => [String(p._id), p.key]));
  return tasks.map((t) => `${keyByProject.get(String(t.project))}-${t.number}`);
}
