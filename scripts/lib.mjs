// Shared helpers. Plain Node, so the same scripts run on Windows, macOS and Linux.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const localDir = path.join(root, '.local');
const envFile = path.join(root, '.env');
export const isWindows = process.platform === 'win32';

export const log = (message) => console.log(`\x1b[32m>\x1b[0m ${message}`);
export function fail(message) {
  console.error(`\x1b[31mx\x1b[0m ${message}`);
  process.exit(1);
}

export function readEnv() {
  if (!fs.existsSync(envFile)) return {};
  return dotenv.parse(fs.readFileSync(envFile));
}

/** Fills only keys that are missing or empty, keeping comments and existing values. */
export function fillEnv(values) {
  let text = fs.readFileSync(fs.existsSync(envFile) ? envFile : path.join(root, '.env.example'), 'utf8');
  const current = dotenv.parse(text);
  for (const [key, value] of Object.entries(values)) {
    if (current[key]) continue;
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    text = pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`;
  }
  fs.writeFileSync(envFile, text, { mode: 0o600 });
  return dotenv.parse(text);
}

export const secret = (bytes = 32) => randomBytes(bytes).toString('hex');

/** Something is listening if either loopback family accepts a connection. */
export async function portBusy(port) {
  const tryHost = (host) => new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.setTimeout(700);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
  const results = await Promise.all([tryHost('127.0.0.1'), tryHost('::1')]);
  return results.some(Boolean);
}

export async function freePort(candidates) {
  for (const port of candidates) if (!(await portBusy(port))) return port;
  return fail(`No free port among ${candidates.join(', ')}.`);
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) fail(`${command}: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

/** Runs a package's CLI with this Node, which avoids .cmd shims on Windows. */
export function bin(name, workspace = '.') {
  const require = [path.join(root, workspace, 'node_modules'), path.join(root, 'node_modules')];
  const [pkg, sub] = name.split(':');
  for (const dir of require) {
    const manifest = path.join(dir, pkg, 'package.json');
    if (!fs.existsSync(manifest)) continue;
    const { bin: entry } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    const file = typeof entry === 'string' ? entry : entry[sub ?? pkg.split('/').pop()];
    return path.join(dir, pkg, file);
  }
  return fail(`${pkg} is not installed. Run "npm ci" first.`);
}

export function start(args, options = {}) {
  return spawn(process.execPath, args, { cwd: root, stdio: 'inherit', ...options });
}

/** Ends a child we started, including the processes it spawned. */
export function stopTree(child) {
  if (!child || child.exitCode !== null || child.signalCode) return;
  if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}

export async function waitFor(check, what, seconds = 60) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${what} was not ready after ${seconds} seconds.`);
}

export const urlReady = (url) => async () => (await fetch(url)).ok;

export async function query(url, sql, params) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000 });
  await client.connect();
  try { return await client.query(sql, params); } finally { await client.end(); }
}

export const databaseName = (url) => decodeURIComponent(new URL(url).pathname.slice(1));
export function withDatabase(url, name) {
  const next = new URL(url);
  next.pathname = `/${name}`;
  return next.toString();
}

export async function ensureDatabase(url) {
  const name = databaseName(url);
  if (!/^[a-z0-9_]+$/.test(name)) fail(`Database name "${name}" may use only a-z, 0-9 and _.`);
  try {
    await query(url, 'select 1');
  } catch (error) {
    if (error.code !== '3D000') throw error;
    await query(withDatabase(url, 'postgres'), `create database "${name}"`);
    log(`Created database ${name}`);
  }
}

export function migrate(url) {
  run(process.execPath, [bin('prisma'), 'migrate', 'deploy'], {
    cwd: path.join(root, 'apps/api'),
    env: { ...process.env, DATABASE_URL: url },
  });
}
