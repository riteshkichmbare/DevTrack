// Starts the backend in watch mode against the local seed database (made by `npm run seed`)
// instead of the MONGODB_URI in .env. Works the same in PowerShell, cmd and Git Bash.
//
// The Redis cache is off by default: the seed data is local, and a far-away Redis only slows it
// down. `npm run dev:seed -- --redis` keeps the REDIS_URL from .env, to try the cache with it.
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const unknown = args.filter((a) => a !== '--redis');
if (unknown.length > 0) {
  console.error(`Unknown option ${unknown.join(' ')}. Usage: npm run dev:seed [-- --redis]`);
  process.exit(1);
}
const withRedis = args.includes('--redis');

const uri = process.env.SEED_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/devtrack_seed';
const shown = uri.replace(/\/\/[^@/]*@/, '//***@'); // never print the password
console.log(`Using seed database ${shown} (log in as ritesh@devtrack.test / Password123; Big Corp has the seed:large data)`);
if (withRedis) {
  console.log(
    process.env.REDIS_URL?.trim()
      ? 'Redis cache: on, using REDIS_URL from .env (/api/v1/health shows whether it connected)'
      : 'Redis cache: --redis given, but REDIS_URL is empty in .env, so the cache stays off',
  );
} else {
  console.log('Redis cache: off (add -- --redis to use the REDIS_URL from .env)');
}

const child = spawn('npx tsx watch --env-file-if-exists=.env src/server.ts', {
  stdio: 'inherit',
  shell: true,
  // Variables already in the environment win over .env, so this overrides the Atlas URI, and
  // without --redis it empties REDIS_URL. This script already loaded .env, so with --redis the
  // child simply inherits the REDIS_URL from it.
  env: { ...process.env, MONGODB_URI: uri, ...(withRedis ? {} : { REDIS_URL: '' }) },
});
child.on('exit', (code) => process.exit(code ?? 0));
