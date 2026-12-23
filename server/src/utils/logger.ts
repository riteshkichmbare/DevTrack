/* Minimal logger. Swap for pino later if structured logs are needed. */
const silent = process.env.NODE_ENV === 'test';

export const logger = {
  info: (...args: unknown[]) => !silent && console.log('[info]', ...args),
  warn: (...args: unknown[]) => !silent && console.warn('[warn]', ...args),
  error: (...args: unknown[]) => console.error('[error]', ...args),
};
