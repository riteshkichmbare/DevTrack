import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** Labels belong to one project, like GitHub repository labels. */
const labelSchema = new Schema(
  {
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 30 },
    color: { type: String, required: true, match: /^#[0-9a-f]{6}$/ }, // lowercase "#rrggbb"
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// "Bug" and "bug" are the same label inside a project (strength 2 ignores case).
labelSchema.index({ project: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export type Label = InferSchemaType<typeof labelSchema>;
export type LabelDocument = HydratedDocument<Label>;

export const LabelModel = model('Label', labelSchema);
