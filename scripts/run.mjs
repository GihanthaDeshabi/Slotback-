// Runs the API and the web app together. Ctrl+C stops both; the database keeps running.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDb } from './db.mjs';
import { preparePractice } from './practice.mjs';
import { bin, fail, log, portBusy, readEnv, root, start, stopTree, urlReady, waitFor } from './lib.mjs';

// dev | start | practice. Practice runs the built app on its own ports, database and cookie.
const practice = process.argv[2] === 'practice';
const mode = practice || process.argv[2] === 'start' ? 'start' : 'dev';
if (!readEnv().DATABASE_URL && !practice) fail('Run "npm run setup" first.');
const env = practice ? await preparePractice() : await ensureDb();
const webPort = env.WEB_PORT || '3000';
const apiPort = env.API_PORT || '4000';
for (const [name, port] of [['WEB_PORT', webPort], ['API_PORT', apiPort]]) {
  if (await portBusy(Number(port))) fail(`Port ${port} is in use. Close that program or set ${name} in .env.`);
}
if (mode === 'start' && !practice) {
  for (const [file, what] of [['apps/api/dist/main.js', 'API'], ['apps/web/.next/BUILD_ID', 'web app']]) {
    if (!fs.existsSync(path.join(root, file))) fail(`The ${what} is not built. Run "npm run build" first.`);
  }
}

const api = start(mode === 'dev' ? [bin('@nestjs/cli:nest'), 'start', '--watch', '--preserveWatchOutput'] : ['dist/main.js'],
  { cwd: path.join(root, 'apps/api'), env: { ...process.env, ...(practice ? env : {}) } });
// Only the public API address is passed to the web process, never the secrets.
const webEnv = { ...process.env, API_PUBLIC_URL: `http://localhost:${apiPort}` };
const web = start([bin('next'), mode, '-H', 'localhost', '-p', webPort], { cwd: path.join(root, 'apps/web'), env: webEnv });

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  stopTree(web);
  stopTree(api);
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
api.on('exit', (code) => stop(code ?? 0));
web.on('exit', (code) => stop(code ?? 0));

waitFor(async () => (await urlReady(`http://localhost:${apiPort}/api/health`)()) && (await urlReady(`http://localhost:${webPort}/login`)()), 'SlotBack', 180)
  .then(() => log(`SlotBack is running
    Web    http://localhost:${webPort}
    API    http://localhost:${apiPort}/api
    Docs   http://localhost:${apiPort}/api/docs
    ${practice ? `Sign-in details: ${env.ACCESS_SHEET}\n    ` : ''}Stop with Ctrl+C. "npm run db:stop" also stops the database.`))
  .catch((error) => { if (!stopping) { console.error(error.message); stop(1); } });
