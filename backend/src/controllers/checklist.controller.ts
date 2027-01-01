import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { CHECKLIST_MAX_ITEMS, TaskModel, type TaskDocument } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { recordActivity } from '../utils/activity.js';
import { socketIdFrom } from '../realtime/io.js';
import { broadcastTask, respondWithTask } from './task.controller.js';

/**
 * A task's checklist. Every change is one atomic update on the task, so two people changing
 * different items at the same moment never lose each other's change.
 */

const params = (res: Response) => res.locals.validated.params as { itemId: string };

async function answer(req: Request, res: Response, task: TaskDocument | null, status = 200) {
  if (!task) throw ApiError.notFound('Checklist item not found');
  await respondWithTask(res, req, task, status);
  broadcastTask(req, task, 'task:updated');
}

/** POST /tasks/:taskId/checklist */
export async function addChecklistItem(req: Request, res: Response) {
  const { text } = res.locals.validated.body as { text: string };
  const task = req.task!;
  const updated = await TaskModel.findOneAndUpdate(
    // Only while there is room: two adds at 49 items can't both get in.
    { _id: task._id, organization: task.organization, [`checklist.${CHECKLIST_MAX_ITEMS - 1}`]: { $exists: false } },
    { $push: { checklist: { text, done: false, doneBy: null, doneAt: null } } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw ApiError.badRequest(`A checklist can have at most ${CHECKLIST_MAX_ITEMS} items`);
  await answer(req, res, updated, 201);
}

/** PATCH /tasks/:taskId/checklist/:itemId: text and/or done. */
export async function updateChecklistItem(req: Request, res: Response) {
  const { itemId } = params(res);
  const { text, done } = res.locals.validated.body as { text?: string; done?: boolean };
  const task = req.task!;
  const itemObjectId = new Types.ObjectId(itemId);
  const base = { _id: task._id, organization: task.organization };

  let updated: TaskDocument | null = null;
  let justTicked: string | null = null;

  if (done === true) {
    // Tick only an unticked item: a real change records one history line, a repeat records none.
    const ticked = await TaskModel.findOneAndUpdate(
      { ...base, checklist: { $elemMatch: { _id: itemObjectId, done: false } } },
      { $set: { 'checklist.$.done': true, 'checklist.$.doneBy': req.user!._id, 'checklist.$.doneAt': new Date() } },
      { returnDocument: 'after' },
    );
    if (ticked) {
      updated = ticked;
      justTicked = ticked.checklist.find((i) => String(i._id) === itemId)?.text ?? null;
    }
  } else if (done === false) {
    updated = await TaskModel.findOneAndUpdate(
      { ...base, 'checklist._id': itemObjectId },
      { $set: { 'checklist.$.done': false, 'checklist.$.doneBy': null, 'checklist.$.doneAt': null } },
      { returnDocument: 'after' },
    );
  }

  if (text !== undefined) {
    updated = await TaskModel.findOneAndUpdate(
      { ...base, 'checklist._id': itemObjectId },
      { $set: { 'checklist.$.text': text } },
      { returnDocument: 'after', runValidators: true },
    );
  }

  // Already ticked (or only unchanged fields): still answer with the current task if the item exists.
  updated ??= await TaskModel.findOne({ ...base, 'checklist._id': itemObjectId });

  if (updated && justTicked) {
    await recordActivity(
      [{ organization: task.organization, project: task.project, task: task._id, actor: req.user!, type: 'checklist_done', to: justTicked }],
      socketIdFrom(req),
    );
  }
  await answer(req, res, updated);
}

/** DELETE /tasks/:taskId/checklist/:itemId */
export async function deleteChecklistItem(req: Request, res: Response) {
  const { itemId } = params(res);
  const task = req.task!;
  const itemObjectId = new Types.ObjectId(itemId);
  const updated = await TaskModel.findOneAndUpdate(
    { _id: task._id, organization: task.organization, 'checklist._id': itemObjectId },
    { $pull: { checklist: { _id: itemObjectId } } },
    { returnDocument: 'after' },
  );
  await answer(req, res, updated);
}

/** PUT /tasks/:taskId/checklist/order: the same items, in a new order. */
export async function reorderChecklist(req: Request, res: Response) {
  const { itemIds } = res.locals.validated.body as { itemIds: string[] };
  const current = await TaskModel.findOne({ _id: req.task!._id, organization: req.task!.organization }).select('checklist');
  if (!current) throw ApiError.notFound('Task not found');

  const byId = new Map(current.checklist.map((item) => [String(item._id), item]));
  const exact = itemIds.length === byId.size && new Set(itemIds).size === itemIds.length && itemIds.every((id) => byId.has(id));
  if (!exact) throw ApiError.badRequest('Send every checklist item exactly once');

  const ids = itemIds.map((id) => new Types.ObjectId(id));
  if (ids.length === 0) return answer(req, res, current);
  const updated = await TaskModel.findOneAndUpdate(
    // Same items as when we read it: nobody added or removed one meanwhile.
    { _id: current._id, checklist: { $size: ids.length }, 'checklist._id': { $all: ids } },
    // Rebuild the order from the items as they are now, so a tick or edit that landed in the
    // meantime is kept rather than overwritten with what we read.
    [
      {
        $set: {
          checklist: {
            $map: {
              input: ids,
              as: 'id',
              in: { $first: { $filter: { input: '$checklist', cond: { $eq: ['$$this._id', '$$id'] } } } },
            },
          },
          updatedAt: '$$NOW',
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true, timestamps: false },
  );
  if (!updated) throw ApiError.conflict('The checklist changed, try again');
  await answer(req, res, updated);
}
