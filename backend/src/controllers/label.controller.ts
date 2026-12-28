import type { Request, Response } from 'express';
import { LabelModel, type LabelDocument } from '../models/label.model.js';
import { TaskModel } from '../models/task.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { runInTransaction } from '../utils/transaction.js';
import type { CreateLabelInput, UpdateLabelInput } from '../validators/task.validators.js';

function toResponse(label: LabelDocument) {
  return { id: String(label._id), projectId: String(label.project), name: label.name, color: label.color };
}

function isDuplicateNameError(err: unknown): boolean {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> } | null;
  return e?.code === 11000 && Boolean(e.keyPattern?.name);
}

const duplicate = (name: string) => ApiError.conflict(`This project already has a label called "${name}"`);

/** The label :labelId, only from this project. */
async function findLabel(req: Request, res: Response): Promise<LabelDocument> {
  const { labelId } = res.locals.validated.params as { labelId: string };
  const label = await LabelModel.findOne({ _id: labelId, project: req.project!._id, organization: req.organization!._id });
  if (!label) throw ApiError.notFound('Label not found');
  return label;
}

/** GET /projects/:projectId/labels (any member), A–Z. */
export async function listLabels(req: Request, res: Response) {
  const labels = await LabelModel.find({ project: req.project!._id, organization: req.organization!._id })
    .collation({ locale: 'en', strength: 2 })
    .sort({ name: 1 });
  sendSuccess(res, { labels: labels.map(toResponse) });
}

/** POST /projects/:projectId/labels (managers). */
export async function createLabel(req: Request, res: Response) {
  const input = res.locals.validated.body as CreateLabelInput;
  try {
    const label = await LabelModel.create({
      organization: req.organization!._id,
      project: req.project!._id,
      name: input.name,
      color: input.color,
      createdBy: req.user!._id,
    });
    sendSuccess(res, { label: toResponse(label) }, 201);
  } catch (err) {
    if (isDuplicateNameError(err)) throw duplicate(input.name);
    throw err;
  }
}

/** PATCH /projects/:projectId/labels/:labelId (managers): rename or recolor. Tasks keep it. */
export async function updateLabel(req: Request, res: Response) {
  const input = res.locals.validated.body as UpdateLabelInput;
  const label = await findLabel(req, res);
  if (input.name !== undefined) label.name = input.name;
  if (input.color !== undefined) label.color = input.color;
  try {
    await label.save();
  } catch (err) {
    if (isDuplicateNameError(err)) throw duplicate(input.name ?? label.name);
    throw err;
  }
  sendSuccess(res, { label: toResponse(label) });
}

/** DELETE /projects/:projectId/labels/:labelId (managers): also removes it from every task. */
export async function deleteLabel(req: Request, res: Response) {
  const label = await findLabel(req, res);
  await runInTransaction(async (session) => {
    await TaskModel.updateMany({ project: label.project, labels: label._id }, { $pull: { labels: label._id } }, { session });
    await LabelModel.deleteOne({ _id: label._id }, { session });
  });
  sendSuccess(res, null);
}
