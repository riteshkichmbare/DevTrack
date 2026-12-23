import type { Response } from 'express';

/**
 * Consistent response shape for every endpoint:
 *   success: { success: true, data, meta? }
 *   error:   { success: false, error: { code, message, details? } }
 */
export function sendSuccess<T>(res: Response, data: T, status = 200, meta?: Record<string, unknown>) {
  return res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
}
