import { disconnectUser } from '../realtime/io.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { MembershipModel } from '../models/membership.model.js';
import { NotificationModel } from '../models/notification.model.js';
import { OrganizationModel } from '../models/organization.model.js';
import { deleteOrganizationAndContent } from '../utils/organizationCleanup.js';
import { removeUserFromOrganizationProjects } from '../utils/projectMembership.js';
import { runInTransaction } from '../utils/transaction.js';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  OAUTH_STATE_COOKIE_NAME,
  clearAuthCookie,
  clearOAuthStateCookie,
  setAuthCookie,
  setOAuthStateCookie,
} from '../utils/authCookie.js';
import { passwordChangedEmail, passwordResetEmail } from '../utils/emailTemplates.js';
import { createOrganizationWithOwner } from '../utils/createOrganization.js';
import { google, isGoogleConfigured } from '../utils/google.js';
import { signToken } from '../utils/jwt.js';
import { logger } from '../utils/logger.js';
import { mailer } from '../utils/mailer.js';
import { EMAIL_AS_PASSWORD_MESSAGE, isEmailAsPassword } from '../validators/auth.validators.js';
import type {
  ChangePasswordInput,
  DeleteAccountInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from '../validators/auth.validators.js';

// 12 is about 250ms per hash: slow on purpose against password guessing. Tests use the
// minimum (4) so the many test sign-ups stay fast; it never applies outside NODE_ENV=test.
const BCRYPT_COST = env.NODE_ENV === 'test' ? 4 : 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

// Compared against when the email is unknown, so a login takes the same time either way
// (otherwise response timing would reveal which emails are registered).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * The user as sent to the client, plus hasPassword: false for accounts that only sign in with
 * Google, so the profile page offers "set a password" instead of asking for a current one.
 */
async function userWithPasswordFlag(user: InstanceType<typeof UserModel>, hasPassword?: boolean) {
  const has = hasPassword ?? Boolean(await UserModel.exists({ _id: user._id, passwordHash: { $exists: true, $nin: [null, ''] } }));
  return { ...user.toJSON(), hasPassword: has };
}

/** Sends an email without making the request wait for it; failures are logged, not shown to the user. */
function sendInBackground(message: Parameters<typeof mailer.send>[0]) {
  mailer.send(message).catch((err: unknown) => logger.error('Failed to send email:', err));
}

// --- Email + password --------------------------------------------------------------------

export async function register(_req: Request, res: Response) {
  const { name, email, password, organizationName } = res.locals.validated.body as RegisterInput;

  if (await UserModel.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  let user;
  try {
    user = await UserModel.create({ name, email, passwordHash });
  } catch (err) {
    // Two registrations with the same email at the same moment: the unique index catches the second.
    if (isDuplicateKeyError(err)) throw ApiError.conflict('An account with this email already exists');
    throw err;
  }

  // Sign-up with an organization name: create it with the new user as owner (and their current
  // organization). If that fails, remove the account too, so signing up again starts clean.
  if (organizationName) {
    try {
      await createOrganizationWithOwner(organizationName, user._id);
    } catch (err) {
      await UserModel.deleteOne({ _id: user._id }).catch(() => undefined);
      throw err;
    }
    user = (await UserModel.findById(user._id))!; // picks up lastOrganization
  }

  setAuthCookie(res, signToken(user.id));
  sendSuccess(res, { user: await userWithPasswordFlag(user, true) }, 201);
}

export async function login(_req: Request, res: Response) {
  const { email, password } = res.locals.validated.body as LoginInput;

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  // Google-only users have no password hash: they also fall through to the dummy comparison.
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user?.passwordHash || !passwordMatches) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  setAuthCookie(res, signToken(user.id));
  sendSuccess(res, { user: await userWithPasswordFlag(user, true) });
}

export function logout(_req: Request, res: Response) {
  clearAuthCookie(res);
  sendSuccess(res, null);
}

export async function me(req: Request, res: Response) {
  const user = req.user!;

  // lastOrganizationId tells the frontend which organization to open. If the user has since left
  // (or been removed from) that organization, forget it instead of pointing them at a 404.
  if (user.lastOrganization) {
    const stillMember = await MembershipModel.exists({ organization: user.lastOrganization, user: user._id });
    if (!stillMember) {
      user.lastOrganization = null;
      await UserModel.updateOne({ _id: user._id }, { lastOrganization: null });
    }
  }

  sendSuccess(res, { user: await userWithPasswordFlag(user) });
}

/** PATCH /auth/me: update the logged-in user's own profile (currently just the name). */
export async function updateMe(req: Request, res: Response) {
  const { name } = res.locals.validated.body as UpdateProfileInput;
  const user = req.user!;

  user.name = name;
  await user.save();

  sendSuccess(res, { user: await userWithPasswordFlag(user) });
}

/** A form error the frontend shows under one field (same shape as zod validation errors). */
function fieldError(field: string, message: string) {
  return new ApiError(400, message, 'VALIDATION_ERROR', [{ path: [field], message }]);
}

/**
 * POST /auth/change-password: a logged-in user sets a new password after confirming the current
 * one. Every other session is logged out (like a reset); this one gets a fresh cookie and stays in.
 */
export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = res.locals.validated.body as ChangePasswordInput;
  const user = await UserModel.findById(req.user!._id).select('+passwordHash');
  if (!user) throw ApiError.unauthorized();

  if (!user.passwordHash) {
    throw new ApiError(
      400,
      'You sign in with Google and have no password yet. Use "Email me a link" to set one.',
      'NO_PASSWORD',
    );
  }
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw fieldError('currentPassword', 'Incorrect password');
  }
  if (isEmailAsPassword(newPassword, user.email)) throw fieldError('newPassword', EMAIL_AS_PASSWORD_MESSAGE);

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
  user.passwordResetTokenHash = undefined; // an unused reset link must not undo this
  user.passwordResetExpires = undefined;
  user.passwordChangedAt = new Date(); // logs out every existing session (see requireAuth)
  await user.save();

  // Issued after passwordChangedAt (same second counts as after), so this session stays valid.
  setAuthCookie(res, signToken(user.id));
  sendInBackground(passwordChangedEmail(user.email, user.name));
  sendSuccess(res, { message: 'Your password has been changed. Other devices have been logged out.' });
  disconnectUser(user.id); // old sessions' live connections; this tab reconnects with the new cookie
}

/**
 * DELETE /auth/me: permanently delete the logged-in user's account.
 *
 * - Organizations where they are the only member are deleted with everything in them.
 * - If they are the only owner of an organization that still has other members, nothing is
 *   deleted (409 OWNS_ORGANIZATIONS): they must make someone else an owner first, exactly as
 *   when leaving it.
 * - Every other organization: they leave it (taken off projects, tasks unassigned). Their
 *   comments stay and show as "Former member". Their own notifications are deleted.
 */
export async function deleteMe(req: Request, res: Response) {
  const { email, password } = res.locals.validated.body as DeleteAccountInput;
  const user = await UserModel.findById(req.user!._id).select('+passwordHash');
  if (!user) throw ApiError.unauthorized();

  if (email !== user.email) throw fieldError('email', 'This does not match your account email');
  if (user.passwordHash) {
    if (!password) throw fieldError('password', 'Enter your password to confirm');
    if (!(await bcrypt.compare(password, user.passwordHash))) throw fieldError('password', 'Incorrect password');
  }

  const memberships = await MembershipModel.find({ user: user._id }).select('organization role');
  const orgsToDelete: typeof user._id[] = [];
  const blocking: string[] = [];

  for (const m of memberships) {
    if (m.role !== 'owner') continue;
    const otherOwners = await MembershipModel.countDocuments({ organization: m.organization, role: 'owner', user: { $ne: user._id } });
    if (otherOwners > 0) continue;
    const otherMembers = await MembershipModel.countDocuments({ organization: m.organization, user: { $ne: user._id } });
    if (otherMembers === 0) orgsToDelete.push(m.organization);
    else blocking.push(String(m.organization));
  }

  if (blocking.length > 0) {
    const orgs = await OrganizationModel.find({ _id: { $in: blocking } }).select('name').sort({ name: 1 });
    const names = orgs.map((o) => o.name);
    throw new ApiError(
      409,
      `You are the only owner of ${names.join(', ')}. Make someone else an owner (or remove the other members) before deleting your account.`,
      'OWNS_ORGANIZATIONS',
      { organizations: orgs.map((o) => ({ id: String(o._id), name: o.name })) },
    );
  }

  const deleting = new Set(orgsToDelete.map(String));
  await runInTransaction(async (session) => {
    for (const orgId of orgsToDelete) await deleteOrganizationAndContent(orgId, session);
    for (const m of memberships) {
      if (deleting.has(String(m.organization))) continue;
      await removeUserFromOrganizationProjects(m.organization, user._id, session);
    }
    await MembershipModel.deleteMany({ user: user._id }, { session });
    // Their own inbox. Notifications they caused for others keep working: names are copied in.
    await NotificationModel.deleteMany({ user: user._id }, { session });
    await UserModel.deleteOne({ _id: user._id }, { session });
  });

  logger.info(`Account deleted: ${String(user._id)} (${orgsToDelete.length} organization(s) removed)`);
  clearAuthCookie(res);
  sendSuccess(res, null);
  disconnectUser(String(user._id));
}

// --- Forgot / reset password -------------------------------------------------------------

const FORGOT_PASSWORD_MESSAGE = 'If an account exists for this email, we sent a link to reset the password.';

export async function forgotPassword(_req: Request, res: Response) {
  const { email } = res.locals.validated.body as ForgotPasswordInput;

  const user = await UserModel.findOne({ email });
  if (user) {
    // The raw token goes only into the email; the database keeps its hash, so a leaked
    // database cannot be used to reset anyone's password.
    const token = randomBytes(32).toString('hex');
    user.passwordResetTokenHash = sha256(token);
    user.passwordResetExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await user.save();

    const link = `${env.CLIENT_URL}/reset-password?token=${token}`;
    sendInBackground(passwordResetEmail(user.email, user.name, link));
  }

  // Same answer whether or not the account exists, so this cannot be used to find registered emails.
  sendSuccess(res, { message: FORGOT_PASSWORD_MESSAGE });
}

export async function resetPassword(_req: Request, res: Response) {
  const { token, password } = res.locals.validated.body as ResetPasswordInput;

  const user = await UserModel.findOne({
    passwordResetTokenHash: sha256(token),
    passwordResetExpires: { $gt: new Date() },
  });
  if (!user) {
    throw new ApiError(400, 'This reset link is invalid or has expired. Please request a new one.', 'INVALID_RESET_TOKEN');
  }
  if (isEmailAsPassword(password, user.email)) throw fieldError('password', EMAIL_AS_PASSWORD_MESSAGE);

  user.passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  user.passwordResetTokenHash = undefined; // one-time use
  user.passwordResetExpires = undefined;
  user.passwordChangedAt = new Date(); // logs out every existing session (see requireAuth)
  await user.save();

  clearAuthCookie(res);
  sendInBackground(passwordChangedEmail(user.email, user.name));
  sendSuccess(res, { message: 'Your password has been reset. You can now log in.' });
  disconnectUser(user.id);
}

// --- Continue with Google ----------------------------------------------------------------

function redirectToLogin(res: Response, error: string) {
  res.redirect(`${env.CLIENT_URL}/login?error=${error}`);
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Google names can be missing, 1 character or very long; the User model needs 2–50 characters. */
function displayName(name: string | undefined, email: string): string {
  const candidate = (name ?? '').trim() || email.split('@')[0]!;
  const trimmed = candidate.slice(0, 50);
  return trimmed.length >= 2 ? trimmed : 'DevTrack user';
}

/** Step 1: GET /auth/google -> send the browser to Google's account picker. */
export function googleStart(_req: Request, res: Response) {
  if (!isGoogleConfigured()) return redirectToLogin(res, 'google_not_configured');

  const state = randomBytes(16).toString('hex');
  setOAuthStateCookie(res, state);
  res.redirect(google.getAuthUrl(state));
}

/** Step 2: Google redirects back to GET /auth/google/callback?code=...&state=... */
export async function googleCallback(req: Request, res: Response) {
  const { code, state, error } = req.query;
  const expectedState: unknown = req.cookies?.[OAUTH_STATE_COOKIE_NAME];
  clearOAuthStateCookie(res);

  if (error === 'access_denied') return redirectToLogin(res, 'google_cancelled');
  if (
    typeof code !== 'string' ||
    typeof state !== 'string' ||
    typeof expectedState !== 'string' ||
    !safeEqual(state, expectedState)
  ) {
    return redirectToLogin(res, 'google_failed');
  }

  let profile;
  try {
    profile = await google.getProfile(code);
  } catch (err) {
    logger.error('Google sign-in failed:', err);
    return redirectToLogin(res, 'google_failed');
  }

  // Only trust emails Google has verified, otherwise someone could claim another person's address.
  if (!profile.emailVerified) return redirectToLogin(res, 'google_email_unverified');

  let user = await UserModel.findOne({ googleId: profile.googleId });
  if (!user) {
    user = await UserModel.findOne({ email: profile.email });
    if (user) {
      // Existing email + password account: link Google to it so both ways of logging in work.
      user.googleId = profile.googleId;
      user.avatarUrl ??= profile.avatarUrl ?? null;
      await user.save();
    } else {
      user = await UserModel.create({
        name: displayName(profile.name, profile.email),
        email: profile.email,
        googleId: profile.googleId,
        avatarUrl: profile.avatarUrl ?? null,
      });
    }
  }

  setAuthCookie(res, signToken(user.id));
  res.redirect(`${env.CLIENT_URL}/app`);
}
