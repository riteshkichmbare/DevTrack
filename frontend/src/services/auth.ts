import { api, ApiRequestError, BASE_URL } from './api';
import type { LoginInput, RegisterInput, User } from '@/types/auth';

type UserResponse = { user: User };

export async function register(input: RegisterInput): Promise<User> {
  const data = await api<UserResponse>('/auth/register', { method: 'POST', body: JSON.stringify(input) });
  return data.user;
}

export async function login(input: LoginInput): Promise<User> {
  const data = await api<UserResponse>('/auth/login', { method: 'POST', body: JSON.stringify(input) });
  return data.user;
}

export async function logout(): Promise<void> {
  await api<null>('/auth/logout', { method: 'POST' });
}

/** Returns the logged-in user, or null when not logged in (401). */
export async function getMe(): Promise<User | null> {
  try {
    const data = await api<UserResponse>('/auth/me');
    return data.user;
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 401) return null;
    throw err;
  }
}

type MessageResponse = { message: string };

/** Always succeeds for a valid email (the server never reveals whether the account exists). */
export async function forgotPassword(email: string): Promise<string> {
  const data = await api<MessageResponse>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  return data.message;
}

export async function resetPassword(token: string, password: string): Promise<string> {
  const data = await api<MessageResponse>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  });
  return data.message;
}

/** Checks the current password, sets the new one, and logs out every other session. */
export async function changePassword(input: { currentPassword: string; newPassword: string }): Promise<string> {
  const data = await api<MessageResponse>('/auth/change-password', { method: 'POST', body: JSON.stringify(input) });
  return data.message;
}

/** A full-page navigation (not fetch): the server redirects to Google and back to /app. */
export const GOOGLE_SIGN_IN_URL = `${BASE_URL}/auth/google`;

export async function updateProfile(input: { name: string }): Promise<User> {
  const data = await api<UserResponse>('/auth/me', { method: 'PATCH', body: JSON.stringify(input) });
  return data.user;
}

/** Permanently deletes the logged-in account (see docs/api.md, DELETE /auth/me). */
export async function deleteAccount(input: { email: string; password?: string }): Promise<void> {
  await api<null>('/auth/me', { method: 'DELETE', body: JSON.stringify(input) });
}
