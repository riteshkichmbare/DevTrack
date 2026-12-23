import { ApiRequestError } from '@/services/api';

/** Turns an API error into a short, friendly message for forms. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiRequestError) {
    if (error.code === 'NETWORK_ERROR' || error.status >= 500) return 'Cannot reach the server. Please try again shortly.';
    if (error.status === 404) return 'This feature is not available yet.';
    return error.message || fallback;
  }
  if (error instanceof TypeError) return 'Cannot reach the server. Check your connection.';
  return fallback;
}
