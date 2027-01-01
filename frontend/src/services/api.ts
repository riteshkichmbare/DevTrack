import { currentSocketId } from '@/lib/realtime';

export const BASE_URL = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

type ApiSuccess<T> = { success: true; data: T; meta?: Record<string, unknown> };
type ApiFailure = { success: false; error: { code: string; message: string; details?: unknown } };

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      // Lets the server skip echoing this change back to our own live connection.
      ...(currentSocketId() ? { 'X-Socket-Id': currentSocketId() } : {}),
      ...options.headers,
    },
  });

  const body = (await res.json().catch(() => null)) as ApiSuccess<T> | ApiFailure | null;

  if (!res.ok || !body || !body.success) {
    const error = body && !body.success ? body.error : undefined;
    throw new ApiRequestError(res.status, error?.code ?? 'NETWORK_ERROR', error?.message ?? res.statusText, error?.details);
  }
  return body.data;
}
