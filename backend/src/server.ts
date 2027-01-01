import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env, isProduction } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { connectCache, disconnectCache } from './config/cache.js';
import { logger } from './utils/logger.js';
import { attachRealtime, closeRealtime } from './realtime/io.js';

/**
 * In production, a URL still pointing at localhost (copied from a local .env) sends users to
 * their own machine, e.g. after "Continue with Google". Say so loudly in the deploy logs.
 */
function warnAboutLocalhostUrls() {
  if (!isProduction) return;
  const urls = { CLIENT_URL: env.CLIENT_URL, GOOGLE_CALLBACK_URL: env.GOOGLE_CALLBACK_URL };
  for (const [name, value] of Object.entries(urls)) {
    if (/\/\/(localhost|127\.0\.0\.1)\b/.test(value)) {
      logger.warn(`${name} points at ${value} in production. Set it to the live URL.`);
    }
  }
}

async function main() {
  warnAboutLocalhostUrls();
  await connectDatabase();
  connectCache();

  const server = createServer(createApp());
  attachRealtime(server); // live updates over Socket.IO, same port

  server.listen(env.PORT, () => {
    logger.info(`DevTrack API running on http://localhost:${env.PORT}/api/v1`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    await closeRealtime();
    server.close();
    await disconnectDatabase();
    await disconnectCache();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Failed to start server:', err);
  process.exit(1);
});
