// Tests that need PostgreSQL. They use databases of their own, never the app database.
//   node scripts/test.mjs integration | race | e2e | serve   (serve = the browser-test app, left open)
import path from 'node:path';
import fs from 'node:fs';
import { ensureDb } from './db.mjs';
import { bin, databaseName, ensureDatabase, fail, log, migrate, portBusy, query, root, run, start, stopTree, urlReady, waitFor, withDatabase } from './lib.mjs';

const kind = process.argv[2];
const extra = process.argv.slice(3);
const env = await ensureDb();
const base = databaseName(env.TEST_DATABASE_URL);
const url = (suffix) => withDatabase(env.TEST_DATABASE_URL, `${base}_${suffix}`);
const api = path.join(root, 'apps/api');
const common = { ...process.env, JWT_SECRET: env.JWT_SECRET, OFFER_LINK_SECRET: env.OFFER_LINK_SECRET, DEMO_MODE: 'true', DEMO_PASSWORD: 'SlotBack!2026' };

async function prepare(suffix) {
  await ensureDatabase(url(suffix));
  migrate(url(suffix));
}

if (kind === 'integration' || kind === 'race') {
  // One database per Jest worker, so files can run side by side without seeing each other.
  const workers = kind === 'race' ? 1 : 2;
  for (let i = 1; i <= workers; i++) await prepare(`${kind}_w${i}`);
  run(process.execPath, [bin('jest', 'apps/api'), '--selectProjects', kind, '--maxWorkers', String(workers), ...extra], {
    cwd: api, env: { ...common, NODE_ENV: 'test', RATE_LIMIT_OFF: 'true', SCHEDULER_OFF: 'true', DATABASE_URL: url(kind) },
  });
} else if (kind === 'e2e' || kind === 'serve') {
  for (const [file, what] of [['apps/api/dist/main.js', 'API'], ['apps/web/.next/BUILD_ID', 'web app']]) {
    if (!fs.existsSync(path.join(root, file))) fail(`The ${what} is not built. Run "npm run build" first.`);
  }
  // Specs that share a studio and its clock run one after another. Two separate copies of the app, each with
  // its own database and ports, let the behaviour and design specs run side by side.
  const groups = kind === 'serve' || extra.length ? [extra] : [['journey', 'paths', 'customer-design'], ['e2e/design', 'businesses']];
  const stacks = groups.map((specs, i) => ({ name: `e2e_${i + 1}`, specs, web: 3100 + i, api: 4100 + i }));
  for (const { web, api: port } of stacks) for (const p of [web, port]) if (await portBusy(p)) fail(`Port ${p} is in use; the browser tests need it.`);
  const running = [];
  const stopAll = () => { for (const child of running) stopTree(child); };
  const runStack = async ({ name, specs, web, api: port }) => {
    const apiUrl = `http://localhost:${port}`;
    const webUrl = `http://localhost:${web}`;
    const settings = { ...common, NODE_ENV: 'test', RATE_LIMIT_OFF: 'true', DATABASE_URL: url(name), WEB_PORT: String(web), API_PORT: String(port), API_PUBLIC_URL: apiUrl };
    running.push(start(['dist/main.js'], { cwd: api, env: settings }));
    running.push(start([bin('next'), 'start', '-H', 'localhost', '-p', String(web)], { cwd: path.join(root, 'apps/web'), env: { ...process.env, NODE_ENV: 'production', API_PUBLIC_URL: apiUrl } }));
    await waitFor(async () => (await urlReady(`${apiUrl}/api/health`)()) && (await urlReady(`${webUrl}/login`)()), 'The test app');
    if (kind === 'serve') {
      log(`Test app on ${webUrl}. Stop with Ctrl+C.`);
      return new Promise((resolve) => process.once('SIGINT', () => resolve(0)));
    }
    return new Promise((resolve) => {
      start([bin('@playwright/test:playwright'), 'test', ...specs], { env: { ...process.env, WEB_URL: webUrl, API_URL: `${apiUrl}/api`, E2E_STACK: name } }).on('close', (code) => resolve(code ?? 1));
    });
  };
  let codes = [1];
  try {
    for (const { name, web, api: port } of stacks) {
      await prepare(name);
      // Start from the seed every time. Only this test database is emptied.
      await query(url(name), 'TRUNCATE "Business", "User" CASCADE');
      run(process.execPath, ['dist/demo/seed.cli.js', 'practice'], { cwd: api, env: { ...common, NODE_ENV: 'test', DATABASE_URL: url(name), WEB_PORT: String(web), API_PORT: String(port), API_PUBLIC_URL: `http://localhost:${port}` } });
    }
    codes = await Promise.all(stacks.map(runStack));
  } catch (error) {
    console.error(error.message);
  } finally {
    stopAll();
  }
  process.exit(Math.max(...codes));
} else fail('Usage: node scripts/test.mjs integration|race|e2e|serve');
