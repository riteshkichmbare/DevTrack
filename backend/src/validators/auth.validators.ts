import { z } from 'zod';

// Keep in sync with frontend/src/lib/validation.ts
const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .pipe(z.email('Enter a valid email address, like name@example.com'));

const newPassword = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  // bcrypt only uses the first 72 bytes of a password
  .max(72, 'Password must be at most 72 characters');

const name = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(50, 'Name must be at most 50 characters');

export const registerSchema = z.object({
  name,
  email,
  password: newPassword,
});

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

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
