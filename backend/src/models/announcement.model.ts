import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** A message sent to a whole organization (project: null) or one project's team. */
const announcementSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subject: { type: String, required: true, trim: true, maxlength: 150 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    recipientCount: { type: Number, required: true, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// For "at most 5 per hour" and an organization's history.
announcementSchema.index({ author: 1, createdAt: -1 });
announcementSchema.index({ organization: 1, createdAt: -1 });

export type Announcement = InferSchemaType<typeof announcementSchema>;
export type AnnouncementDocument = HydratedDocument<Announcement>;

export const AnnouncementModel = model('Announcement', announcementSchema);
