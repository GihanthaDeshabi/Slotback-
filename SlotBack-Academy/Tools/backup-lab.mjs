// node SlotBack-Academy/Tools/backup-lab.mjs
// Backs up the fictional practice database, restores it into a second database and compares every table.
// It only reads slotback_practice, and it only writes slotback_restore_check. A backup is proven by a restore.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDb } from '../../scripts/db.mjs';
import { ensureDatabase, fail, isWindows, localDir, log, query, withDatabase } from '../../scripts/lib.mjs';

const SOURCE = 'slotback_practice';
const COPY = 'slotback_restore_check';
const url = new URL((await ensureDb()).DATABASE_URL);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) fail('This lab works only on this computer.');
const marker = path.join(localDir, 'pgbin');
if (!fs.existsSync(marker)) fail('This lab needs DB_MODE=local, where setup knows the PostgreSQL programs.');
const binDir = fs.readFileSync(marker, 'utf8').trim();

const folder = path.join(localDir, 'backups');
fs.mkdirSync(folder, { recursive: true });
const file = path.join(folder, `practice-${new Date().toISOString().slice(0, 19).replaceAll(':', '')}.dump`);
const server = ['-h', url.hostname, '-p', url.port, '-U', decodeURIComponent(url.username)];
const tool = (name, args) => {
  // The password goes through the environment, so it is not visible in the process list.
  const done = spawnSync(path.join(binDir, isWindows ? `${name}.exe` : name), [...server, ...args], { encoding: 'utf8', env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) } });
  if (done.status !== 0) fail(`${name} failed:\n${done.stderr || done.error?.message}`);
};
const counts = async (name) => {
  const target = withDatabase(url.href, name);
  const { rows } = await query(target, "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const result = {};
  for (const { tablename } of rows) {
    // A checksum over the sorted rows notices a changed value, not only a missing row.
    const { rows: [row] } = await query(target, `SELECT count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS sum FROM "${tablename}" t`);
    result[tablename] = `${row.n} ${row.sum}`;
  }
  return result;
};

const before = await counts(SOURCE);
tool('pg_dump', ['-d', SOURCE, '-Fc', '--no-owner', '-f', file]);
log(`Backup written: .local/backups/${path.basename(file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
await ensureDatabase(withDatabase(url.href, COPY));
tool('pg_restore', ['-d', COPY, '--clean', '--if-exists', '--no-owner', '--exit-on-error', '--single-transaction', file]);
const after = await counts(COPY);
const different = Object.keys({ ...before, ...after }).filter((t) => before[t] !== after[t]);
console.table(Object.entries(before).map(([table, value]) => ({ table, rows: Number(value.split(' ')[0]), same: before[table] === after[table] })));
if (different.length) fail(`Different after the restore: ${different.join(', ')}. Was the practice app in use during the lab?`);
log(`Restore proven: ${Object.keys(before).length} tables in ${COPY} are identical.`);
