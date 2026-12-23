import { api, ApiRequestError } from './api';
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
