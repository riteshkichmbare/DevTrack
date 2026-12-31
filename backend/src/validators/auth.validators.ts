import { z } from 'zod';

// Keep in sync with frontend/src/lib/validation.ts
const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .pipe(z.email('Enter a valid email address, like name@example.com'));

/** Password rules, for every place a password is set (sign up, reset, change). */
export const PASSWORD_RULES = 'At least 8 characters, with a letter and a number';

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

export const registerSchema = z
  .object({ name, email, password: newPassword })
  .refine((d) => !isEmailAsPassword(d.password, d.email), { message: EMAIL_AS_PASSWORD_MESSAGE, path: ['password'] });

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
