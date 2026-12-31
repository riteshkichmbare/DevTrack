// Starts the backend in watch mode against the local seed database (made by `npm run seed`)
// instead of the MONGODB_URI in .env, with no Redis cache. Works the same in PowerShell, cmd and Git Bash.
import { spawn } from 'node:child_process';

const uri = process.env.SEED_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/devtrack_seed';
const shown = uri.replace(/\/\/[^@/]*@/, '//***@'); // never print the password
console.log(`Using seed database ${shown} (log in as ritesh@devtrack.test / Password123; Big Corp has the seed:large data)`);

const child = spawn('npx tsx watch --env-file-if-exists=.env src/server.ts', {
  stdio: 'inherit',
  shell: true,
  // Variables already in the environment win over .env, so this overrides the Atlas URI and
  // turns off REDIS_URL: seed data is local, and a far-away Redis would only slow it down.
  env: { ...process.env, MONGODB_URI: uri, REDIS_URL: '' },
});
child.on('exit', (code) => process.exit(code ?? 0));
