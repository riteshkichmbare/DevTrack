import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Each test file starts its own in-memory MongoDB. Starting several at once is slow enough
    // on Windows/OneDrive to hit start-up timeouts, so run the files one after another.
    fileParallelism: false,
    env: { NODE_ENV: 'test', JWT_SECRET: 'test-secret-at-least-32-characters-long', GITHUB_WEBHOOK_SECRET: 'test-webhook-secret', REDIS_URL: '' }, // tests use the in-memory cache, never a real Redis
  },
});
