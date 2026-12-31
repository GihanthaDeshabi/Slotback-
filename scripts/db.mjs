// PostgreSQL for this project only. It never stops or edits another server.
//   node scripts/db.mjs start | stop | status
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  databaseName, ensureDatabase, fail, fillEnv, freePort, isWindows, localDir, log, portBusy, query, readEnv, root,
  secret, waitFor,
} from './lib.mjs';

const PORTS = [5432, 5442, 5443, 5444, 5445, 5446, 5447];
const dataDir = path.join(localDir, 'pgdata');
const exe = (name) => (isWindows ? `${name}.exe` : name);
const quiet = (command, args, options = {}) => spawnSync(command, args, { encoding: 'utf8', ...options });

const dockerRunning = () => quiet('docker', ['info', '--format', '{{.ServerVersion}}']).status === 0;

function findPostgres(configured) {
  const folders = [];
  if (configured) folders.push(configured);
  const which = quiet(isWindows ? 'where' : 'which', [exe('initdb')]);
  if (which.status === 0) folders.push(path.dirname(which.stdout.split(/\r?\n/)[0]));
  const versions = (base) => (fs.existsSync(base) ? fs.readdirSync(base) : [])
    .filter((v) => Number(v) >= 14).sort((a, b) => b - a).map((v) => path.join(base, v, 'bin'));
  if (isWindows) folders.push(...versions('C:\\Program Files\\PostgreSQL'));
  folders.push(...versions('/usr/lib/postgresql'));
  for (const prefix of ['/opt/homebrew/opt', '/usr/local/opt']) {
    for (const v of [18, 17, 16, 15, 14]) folders.push(`${prefix}/postgresql@${v}/bin`);
  }
  return folders.find((f) => fs.existsSync(path.join(f, exe('initdb'))) && fs.existsSync(path.join(f, exe('pg_ctl'))));
}

const manual = `No database could be started. Choose one:
  1. Start Docker Desktop, then run "npm run setup" again.
  2. Install PostgreSQL 14 or newer (https://www.postgresql.org/download/), then run "npm run setup" again.
     If it is in an unusual folder, set PG_BIN in .env.
  3. Use your own server: in .env set DB_MODE=external, DATABASE_URL and TEST_DATABASE_URL.`;

/** The cluster remembers which version created it; use the matching programs. */
function clusterBin(env) {
  const marker = path.join(localDir, 'pgbin');
  if (fs.existsSync(marker)) {
    const saved = fs.readFileSync(marker, 'utf8').trim();
    if (fs.existsSync(path.join(saved, exe('pg_ctl')))) return saved;
  }
  return findPostgres(env.PG_BIN);
}

const localRunning = (binDir) => quiet(path.join(binDir, exe('pg_ctl')), ['status', '-D', dataDir]).status === 0;

async function startLocal(env) {
  const binDir = clusterBin(env) ?? fail(manual);
  fs.mkdirSync(localDir, { recursive: true });
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
    log('Creating a private PostgreSQL server in .local/pgdata');
    const passwordFile = path.join(localDir, 'pw.tmp');
    fs.writeFileSync(passwordFile, env.DB_PASSWORD, { mode: 0o600 });
    const init = quiet(path.join(binDir, exe('initdb')), [
      '-D', dataDir, '-U', 'slotback', '--auth=scram-sha-256', `--pwfile=${passwordFile}`, '-E', 'UTF8', '--locale=C',
    ]);
    fs.rmSync(passwordFile, { force: true });
    if (init.status !== 0) fail(`initdb failed:\n${init.stderr || init.error?.message}`);
    fs.writeFileSync(path.join(localDir, 'pgbin'), binDir);
    fs.appendFileSync(path.join(dataDir, 'postgresql.conf'),
      "\n# SlotBack\nlisten_addresses = '127.0.0.1'\nshared_buffers = 64MB\nmax_connections = 100\nunix_socket_directories = ''\n");
  }
  if (localRunning(binDir)) return;
  if (await portBusy(Number(env.DB_PORT))) {
    fail(`Port ${env.DB_PORT} is used by another program. Set a free DB_PORT in .env and use it in both DATABASE_URL values.`);
  }
  log(`Starting PostgreSQL on 127.0.0.1:${env.DB_PORT}`);
  // stdio must be ignored: the server would otherwise inherit and hold this terminal open.
  const started = spawnSync(path.join(binDir, exe('pg_ctl')), [
    'start', '-D', dataDir, '-l', path.join(localDir, 'postgres.log'), '-o', `-p ${env.DB_PORT}`, '-w',
  ], { stdio: 'ignore', windowsHide: true });
  if (started.status !== 0) fail('PostgreSQL did not start. See .local/postgres.log');
}

function startDocker() {
  log('Starting PostgreSQL with Docker Compose');
  const up = spawnSync('docker', ['compose', 'up', '-d', '--wait'], { cwd: root, stdio: 'inherit' });
  if (up.status !== 0) fail('Docker Compose could not start PostgreSQL. Is DB_PORT free?');
}

function resolveMode(env) {
  const mode = env.DB_MODE || 'auto';
  if (mode !== 'auto') return mode;
  // Data already created by one method stays with that method.
  if (fs.existsSync(path.join(dataDir, 'PG_VERSION'))) return 'local';
  return dockerRunning() ? 'docker' : 'local';
}

export async function ensureDb() {
  let env = readEnv();
  if ((env.DB_MODE || 'auto') !== 'external') {
    const port = env.DB_PORT || await freePort(PORTS);
    const password = env.DB_PASSWORD || secret(16);
    const url = (name) => `postgresql://slotback:${password}@127.0.0.1:${port}/${name}`;
    env = fillEnv({ DB_PORT: port, DB_PASSWORD: password, DATABASE_URL: url('slotback'), TEST_DATABASE_URL: url('slotback_test') });
    if (resolveMode(env) === 'docker') startDocker();
    else await startLocal(env);
  }
  if (!env.DATABASE_URL || !env.TEST_DATABASE_URL) fail('Set DATABASE_URL and TEST_DATABASE_URL in .env.');
  const [app, test] = [databaseName(env.DATABASE_URL), databaseName(env.TEST_DATABASE_URL)];
  if (app === test || !test.includes('test')) fail('TEST_DATABASE_URL must name a different database that contains "test".');
  await waitFor(async () => {
    try { await query(env.DATABASE_URL, 'select 1'); } catch (error) {
      if (error.code === '28P01') fail('PostgreSQL rejected the password in DATABASE_URL.');
      if (error.code !== '3D000') throw error;
    }
    return true;
  }, 'PostgreSQL', 45).catch((error) => fail(error.message));
  await ensureDatabase(env.DATABASE_URL);
  return env;
}

function stop() {
  const env = readEnv();
  const mode = resolveMode(env);
  if (mode === 'external') return log('External server: nothing to stop.');
  if (mode === 'docker') return void spawnSync('docker', ['compose', 'stop'], { cwd: root, stdio: 'inherit' });
  const binDir = clusterBin(env);
  if (!binDir || !fs.existsSync(dataDir) || !localRunning(binDir)) return log('SlotBack PostgreSQL is not running.');
  spawnSync(path.join(binDir, exe('pg_ctl')), ['stop', '-D', dataDir, '-m', 'fast'], { stdio: 'ignore' });
  return log('Stopped SlotBack PostgreSQL. Data stays in .local/pgdata.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = process.argv[2];
  if (command === 'start') { await ensureDb(); log('Database ready.'); }
  else if (command === 'stop') stop();
  else if (command === 'status') {
    const env = readEnv();
    if (!env.DATABASE_URL) fail('Not set up yet. Run "npm run setup".');
    try {
      const { rows } = await query(env.DATABASE_URL, 'select version()');
      log(`Mode ${resolveMode(env)}, 127.0.0.1:${env.DB_PORT}\n  ${rows[0].version}`);
    } catch (error) { fail(`Not reachable: ${error.message}`); }
  } else fail('Usage: node scripts/db.mjs start|stop|status');
}
