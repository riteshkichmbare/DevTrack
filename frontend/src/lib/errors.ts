import { ApiRequestError } from '@/services/api';

/** Turns an API error into a short, friendly message for forms. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiRequestError) {
    if (error.code === 'NETWORK_ERROR' || error.status >= 500) return 'Cannot reach the server. Please try again shortly.';
    // A missing endpoint (backend not updated yet). Other 404s carry a useful message, e.g. "Member not found".
    if (error.status === 404 && error.message.startsWith('Route not found')) return 'This feature is not available yet.';
    return error.message || fallback;
  }
  if (error instanceof TypeError) return 'Cannot reach the server. Check your connection.';
  return fallback;
}
