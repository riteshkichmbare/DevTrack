import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiRequestError } from '@/services/api';

type ZodIssueLike = { path?: (string | number)[]; message?: string };

/**
 * Copies backend VALIDATION_ERROR details onto form fields.
 * Returns true if at least one field error was set.
 */
export function applyServerFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!(error instanceof ApiRequestError) || error.code !== 'VALIDATION_ERROR' || !Array.isArray(error.details)) {
    return false;
  }
  let applied = false;
  for (const issue of error.details as ZodIssueLike[]) {
    const field = issue.path?.[0];
    if (typeof field === 'string' && (fields as readonly string[]).includes(field)) {
      setError(field as Path<T>, { type: 'server', message: issue.message ?? 'Invalid value' });
      applied = true;
    }
  }
  return applied;
}
