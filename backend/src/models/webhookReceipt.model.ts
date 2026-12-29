import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const RECEIPT_STATUSES = ['processing', 'processed', 'ignored', 'failed'] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

/** How long delivery ids are remembered. GitHub only redelivers recent deliveries, so 30 days is plenty. */
export const RECEIPT_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * One row per GitHub webhook delivery (its X-GitHub-Delivery id). GitHub can send the same delivery
 * more than once (retries, "Redeliver" button); the unique id makes sure each is processed once.
 */
const webhookReceiptSchema = new Schema(
  {
    deliveryId: { type: String, required: true, unique: true },
    event: { type: String, required: true },
    action: { type: String, default: null },
    installationId: { type: Number, default: null },
    status: { type: String, enum: RECEIPT_STATUSES, default: 'processing' },
    /** Why it was ignored, or the error if it failed. */
    reason: { type: String, default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

webhookReceiptSchema.index({ createdAt: 1 }, { expireAfterSeconds: RECEIPT_TTL_SECONDS });

export type WebhookReceipt = InferSchemaType<typeof webhookReceiptSchema>;
export type WebhookReceiptDocument = HydratedDocument<WebhookReceipt>;

export const WebhookReceiptModel = model('WebhookReceipt', webhookReceiptSchema);
