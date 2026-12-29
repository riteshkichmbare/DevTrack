import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { WebhookReceiptModel, type WebhookReceiptDocument } from '../models/webhookReceipt.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { handleGithubEvent } from '../utils/githubEvents.js';
import { verifyGithubSignature } from '../utils/githubSignature.js';
import { logger } from '../utils/logger.js';

/** A delivery stuck in "processing" this long (server crashed mid-way) may be taken again. */
const STALE_PROCESSING_MS = 5 * 60 * 1000;

/**
 * Records the delivery and returns its receipt, or null if it was already handled (or is being
 * handled right now). A delivery that failed before, or got stuck, is taken again, so GitHub's
 * "Redeliver" can retry it.
 */
async function claimDelivery(fields: { deliveryId: string; event: string; action: string | null; installationId: number | null }) {
  try {
    return await WebhookReceiptModel.create({ ...fields, status: 'processing' });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }
  return WebhookReceiptModel.findOneAndUpdate(
    {
      deliveryId: fields.deliveryId,
      $or: [{ status: 'failed' }, { status: 'processing', updatedAt: { $lt: new Date(Date.now() - STALE_PROCESSING_MS) } }],
    },
    { $set: { status: 'processing', reason: null } },
    { returnDocument: 'after' },
  );
}

/**
 * POST /api/v1/webhooks/github
 *
 * Mounted with express.raw() before express.json() (see app.ts): the signature is computed over
 * the exact bytes GitHub sent. Events are processed before answering: they are a few small database
 * writes, well inside GitHub's 10 second limit, and the status code then tells GitHub (and its
 * "Recent Deliveries" page) whether processing worked.
 */
export async function githubWebhook(req: Request, res: Response) {
  const secret = env.GITHUB_WEBHOOK_SECRET;
  if (!secret) throw new ApiError(503, 'GitHub webhooks are not configured on this server', 'WEBHOOK_NOT_CONFIGURED');

  const body: unknown = req.body;
  if (!Buffer.isBuffer(body)) throw ApiError.badRequest('Expected a JSON body (Content-Type: application/json)');
  if (!verifyGithubSignature(body, req.get('x-hub-signature-256'), secret)) {
    throw new ApiError(401, 'Invalid webhook signature', 'INVALID_SIGNATURE');
  }

  const deliveryId = req.get('x-github-delivery');
  const event = req.get('x-github-event');
  if (!deliveryId || !event) throw ApiError.badRequest('Missing X-GitHub-Delivery or X-GitHub-Event header');

  let payload: { action?: unknown; installation?: { id?: unknown } };
  try {
    payload = JSON.parse(body.toString('utf8'));
  } catch {
    throw ApiError.badRequest('The body is not valid JSON');
  }

  const receipt: WebhookReceiptDocument | null = await claimDelivery({
    deliveryId,
    event,
    action: typeof payload.action === 'string' ? payload.action : null,
    installationId: typeof payload.installation?.id === 'number' ? payload.installation.id : null,
  });
  if (!receipt) return sendSuccess(res, { status: 'duplicate' });

  try {
    const result = await handleGithubEvent(event, payload);
    receipt.status = result.status;
    receipt.reason = result.reason ?? null;
    receipt.processedAt = new Date();
    await receipt.save();
    logger.info(`GitHub ${event}${receipt.action ? '.' + receipt.action : ''} ${deliveryId}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`);
    return sendSuccess(res, result);
  } catch (err) {
    receipt.status = 'failed';
    receipt.reason = String((err as Error)?.message ?? err).slice(0, 1000);
    receipt.processedAt = new Date();
    await receipt.save().catch(() => {});
    logger.warn(`GitHub ${event} ${deliveryId} failed:`, receipt.reason);
    throw err;
  }
}
