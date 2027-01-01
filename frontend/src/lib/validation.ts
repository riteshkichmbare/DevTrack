import { z } from 'zod';
import { INVITABLE_ROLES } from '@/types/invitation';

// Keep in sync with the backend rules (backend/src/validators/auth.validators.ts, docs/api.md).

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .pipe(z.email('Enter a valid email address, like name@example.com'));

/** Shown under every new-password field. */
export const PASSWORD_RULES = 'At least 8 characters, with a letter and a number.';

const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must include a letter and a number');

const isEmailAsPassword = (password: string, email: string) =>
  password.trim().toLowerCase() === email.trim().toLowerCase();
const EMAIL_AS_PASSWORD_MESSAGE = "Password can't be your email address";

const passwordsMatch = {
  check: (data: { password: string; confirmPassword: string }) => data.password === data.confirmPassword,
  options: { message: 'Passwords do not match', path: ['confirmPassword'] },
};

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

const personName = (label: string) =>
  z.string().trim().min(1, `${label} is required`).max(30, `${label} must be at most 30 characters`);

/**
 * Sign up: first and last name, the organization to create, and the login details.
 * Someone joining through an invitation has no organization to create (needsOrganization = false).
 */
export function makeRegisterSchema({ needsOrganization }: { needsOrganization: boolean }) {
  return z
    .object({
      firstName: personName('First name'),
      lastName: personName('Last name'),
      organizationName: needsOrganization
        ? z
            .string()
            .trim()
            .min(1, 'Organization name is required')
            .min(2, 'Organization name must be at least 2 characters')
            .max(60, 'Organization name must be at most 60 characters')
        : z.string().optional(),
      email,
      password: newPassword,
      confirmPassword: z.string().min(1, 'Please confirm your password'),
    })
    .refine((d) => `${d.firstName} ${d.lastName}`.length <= 50, {
      message: 'First and last name must be at most 50 characters together',
      path: ['lastName'],
    })
    .refine(passwordsMatch.check, passwordsMatch.options)
    .refine((d) => !isEmailAsPassword(d.password, d.email), { message: EMAIL_AS_PASSWORD_MESSAGE, path: ['password'] });
}

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    password: newPassword,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine(passwordsMatch.check, passwordsMatch.options);

/** Change password while logged in: the current one first, then the new one twice. */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(72, 'Password must be at most 72 characters'),
    newPassword,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'New password must be different from your current one',
    path: ['newPassword'],
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<ReturnType<typeof makeRegisterSchema>>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const organizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Organization name must be at least 2 characters')
    .max(60, 'Organization name must be at most 60 characters'),
});

export const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(50, 'Name is too long'),
});

export type OrganizationFormValues = z.infer<typeof organizationSchema>;
export type ProfileFormValues = z.infer<typeof profileSchema>;

export const inviteSchema = z.object({
  email,
  role: z.enum(INVITABLE_ROLES, { error: 'Choose a role' }),
});

export type InviteFormValues = z.infer<typeof inviteSchema>;
