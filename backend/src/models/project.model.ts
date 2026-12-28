import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const PROJECT_STATUSES = ['active', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

const projectMemberSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    addedAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const projectSchema = new Schema(
  {
    // The data-isolation field: every query must filter by it (see loadProject).
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    // Prefix for task keys (DT-42). Unique per organization and never changed after creation.
    key: { type: String, required: true, uppercase: true, trim: true, immutable: true },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    status: { type: String, enum: PROJECT_STATUSES, default: 'active' },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lead: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    // Embedded: projects have a few to a few dozen members, almost always shown with the project.
    members: { type: [projectMemberSchema], default: [] },
    // Week 4: each new task does { $inc: { taskCounter: 1 } } atomically and uses the new value.
    taskCounter: { type: Number, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// One "WEB" per organization (other organizations may have their own "WEB").
projectSchema.index({ organization: 1, key: 1 }, { unique: true });
// "Active projects of this organization".
projectSchema.index({ organization: 1, status: 1 });
// "My projects".
projectSchema.index({ organization: 1, 'members.user': 1 });

export type Project = InferSchemaType<typeof projectSchema>;
export type ProjectDocument = HydratedDocument<Project>;

export const ProjectModel = model('Project', projectSchema);
