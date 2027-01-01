import { z } from 'zod';
import { organizationName } from './organization.validators.js';

// Keep in sync with frontend/src/lib/validation.ts
const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .pipe(z.email('Enter a valid email address, like name@example.com'));

/** Password rules, for every place a password is set (sign up, reset, change). */
const newPassword = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  // bcrypt only uses the first 72 bytes of a password
  .max(72, 'Password must be at most 72 characters')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must include a letter and a number');

/** True when the password is just the email (any letter case): the first thing anyone would guess. */
export function isEmailAsPassword(password: string, email: string): boolean {
  return password.trim().toLowerCase() === email.trim().toLowerCase();
}

export const EMAIL_AS_PASSWORD_MESSAGE = "Password can't be your email address";

const name = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(50, 'Name must be at most 50 characters');

const personName = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(30, `${label} must be at most 30 characters`);

/**
 * Sign up. The sign-up page sends firstName + lastName (saved together as `name`) and, unless the
 * person is joining through an invitation, organizationName: that organization is created with
 * them as its owner. A single `name` is still accepted (scripts, older clients).
 */
export const registerSchema = z
  .object({
    name: name.optional(),
    firstName: personName('First name').optional(),
    lastName: personName('Last name').optional(),
    organizationName: organizationName.optional(),
    email,
    password: newPassword,
  })
  .superRefine((d, ctx) => {
    if (d.name === undefined) {
      if (d.firstName === undefined) ctx.addIssue({ code: 'custom', path: ['firstName'], message: 'First name is required' });
      if (d.lastName === undefined) ctx.addIssue({ code: 'custom', path: ['lastName'], message: 'Last name is required' });
      if (d.firstName && d.lastName && `${d.firstName} ${d.lastName}`.length > 50) {
        ctx.addIssue({ code: 'custom', path: ['lastName'], message: 'First and last name must be at most 50 characters together' });
      }
    }
    if (isEmailAsPassword(d.password, d.email)) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: EMAIL_AS_PASSWORD_MESSAGE });
    }
  })
  .transform(({ name, firstName, lastName, organizationName, email, password }) => ({
    name: name ?? `${firstName} ${lastName}`,
    email,
    password,
    organizationName,
  }));

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({ email });

/** PATCH /auth/me: only the name can be changed here (email and password have their own flows). */
export const updateProfileSchema = z.object({ name });

export const resetPasswordSchema = z.object({
  token: z.string({ error: 'Reset token is required' }).regex(/^[a-f0-9]{64}$/, 'Invalid reset link'),
  password: newPassword,
});

/**
 * DELETE /auth/me: the person types their email to confirm, plus their password when the account
 * has one (accounts created with Google may not).
 */
export const deleteAccountSchema = z.object({
  email,
  password: z.string().max(72, 'Password must be at most 72 characters').optional(),
});

/**
 * POST /auth/change-password: the current password proves it is really them (a stolen session
 * alone cannot take over the account). The email check needs the account, so it is in the controller.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ error: 'Enter your current password' })
      .min(1, 'Enter your current password')
      .max(72, 'Password must be at most 72 characters'),
    newPassword,
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'New password must be different from your current one',
    path: ['newPassword'],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
