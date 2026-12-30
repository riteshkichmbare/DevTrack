import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 50 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // Not required: users who sign up with Google have no password until they set one with "Forgot password".
    // select: false -> never returned by queries unless explicitly requested with .select('+passwordHash')
    passwordHash: { type: String, select: false },
    // Google account id ("sub" claim). sparse: the unique rule ignores users without one.
    googleId: { type: String, unique: true, sparse: true, select: false },
    avatarUrl: { type: String, default: null },
    // The organization to open after login. Changed by POST /organizations/:orgId/switch.
    lastOrganization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },

    // Password reset: only the SHA-256 hash of the emailed token is stored.
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    // Tokens issued before this moment are rejected (logs out other sessions after a password reset).
    passwordChangedAt: { type: Date, select: false },

    // Which notification emails to send. In-app notifications are always on.
    emailNotifications: {
      assigned: { type: Boolean, default: true },
      comments: { type: Boolean, default: true },
      statusChanges: { type: Boolean, default: false },
      pullRequests: { type: Boolean, default: false },
      projectAdded: { type: Boolean, default: false },
      announcements: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
    toJSON: {
      // Shape every user sent to the client: `id` instead of `_id`, and never secrets.
      transform: (_doc, ret: Record<string, unknown>) => {
        ret.id = String(ret._id);
        ret.lastOrganizationId = ret.lastOrganization ? String(ret.lastOrganization) : null;
        delete ret.lastOrganization;
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.googleId;
        delete ret.passwordResetTokenHash;
        delete ret.passwordResetExpires;
        delete ret.passwordChangedAt;
        delete ret.emailNotifications; // served by /notifications/settings
        return ret;
      },
    },
  },
);

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;

export const UserModel = model('User', userSchema);
