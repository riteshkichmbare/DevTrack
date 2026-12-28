import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    // URL-friendly name for frontend links, e.g. /app/college-project. Never changes after creation,
    // so renaming an organization does not break saved links.
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        ret.id = String(ret._id);
        ret.createdBy = String(ret.createdBy);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export type Organization = InferSchemaType<typeof organizationSchema>;
export type OrganizationDocument = HydratedDocument<Organization>;

export const OrganizationModel = model('Organization', organizationSchema);
