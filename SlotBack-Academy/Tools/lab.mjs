// node SlotBack-Academy/Tools/lab.mjs 01 ["Business name"]
// Runs one SQL lab on the practice database and prints the rows. The connection is read only: PostgreSQL refuses any write.
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { ensureDb } from '../../scripts/db.mjs';
import { fail, withDatabase } from '../../scripts/lib.mjs';
import { dir, read } from './lib.mjs';

const [number, business] = process.argv.slice(2);
const file = fs.readdirSync(dir('Labs')).find((f) => f.endsWith('.sql') && f.startsWith(`${number}-`));
if (!file) fail('Usage: node SlotBack-Academy/Tools/lab.mjs 01|02|03|04 ["Business name"]');
const url = withDatabase((await ensureDb()).DATABASE_URL, 'slotback_practice');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) fail('Labs run only on this computer.');
let sql = read(path.join(dir('Labs'), file));
if (business) sql = sql.replace(/(FROM "Business" WHERE name = )'[^']*'/g, (_, start) => `${start}'${business.replaceAll("'", "''")}'`);

const client = new pg.Client({ connectionString: url, options: '-c default_transaction_read_only=on -c timezone=UTC' });
await client.connect();
try {
  const titles = [...sql.matchAll(/^-- (\d\. .*)$/gm)].map((m) => m[1]);
  for (const [i, { rows }] of [await client.query(sql)].flat().entries()) {
    console.log(`\n${titles[i] ?? ''}`);
    if (rows.length) console.table(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : v]))));
    else console.log('  (no rows)');
  }
} finally { await client.end(); }
