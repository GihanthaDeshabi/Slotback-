// The practice app: five fictional businesses in a database of their own. Safe to repeat.
//   node scripts/practice.mjs        prepare the database and the sign-in sheet
//   npm run practice                 the same, then start the built app on ports 3200 and 4200
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureDb } from './db.mjs';
import { ensureDatabase, fail, fillEnv, localDir, log, migrate, query, root, run, secret, withDatabase } from './lib.mjs';

const DATABASE = 'slotback_practice';
const sheet = path.join(root, 'SlotBack-Academy', 'Private', 'Practice-Access.md');
const passwordFile = path.join(localDir, 'practice.json');

/** One password for the ten fictional accounts, made on this computer and kept in ignored files. */
function practicePassword() {
  if (fs.existsSync(passwordFile)) return JSON.parse(fs.readFileSync(passwordFile, 'utf8')).password;
  const password = `practice-${secret(5)}`;
  fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(passwordFile, `${JSON.stringify({ password })}\n`, { mode: 0o600 });
  return password;
}

async function writeSheet(url, password, webPort) {
  const { rows } = await query(url, `
    SELECT b.name, m.role, u.name AS person, u.email, b.slug FROM "Business" b
    JOIN "Membership" m ON m."businessId" = b.id AND m."archivedAt" IS NULL JOIN "User" u ON u.id = m."userId"
    WHERE b."isDemo" AND u.email LIKE '%.example' ORDER BY b."createdAt", m.role`);
  fs.mkdirSync(path.dirname(sheet), { recursive: true });
  fs.writeFileSync(sheet, `# Practice access

Made by \`npm run practice:setup\` for this computer only. Git ignores this folder. Every person is fictional.

- Address: http://localhost:${webPort}/login
- Password for every account below: \`${password}\` (unless you changed one in Settings)

| Business | Role | Person | Email | Public waitlist |
|---|---|---|---|---|
${rows.map((r) => `| ${r.name} | ${r.role === 'OWNER' ? 'Owner' : 'Staff'} | ${r.person} | ${r.email} | /join/${r.slug} |`).join('\n')}
`, { mode: 0o600 });
}

export async function preparePractice() {
  for (const [file, what] of [['apps/api/dist/main.js', 'API'], ['apps/web/.next/BUILD_ID', 'web app']]) {
    if (!fs.existsSync(path.join(root, file))) fail(`The ${what} is not built. Run "npm run build" first.`);
  }
  fillEnv({ JWT_SECRET: secret(), OFFER_LINK_SECRET: secret() });
  const env = await ensureDb();
  const url = withDatabase(env.DATABASE_URL, DATABASE);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) fail('Practice workspaces are created only on this computer. DATABASE_URL points somewhere else.');
  await ensureDatabase(url);
  migrate(url);
  const password = practicePassword();
  const settings = {
    ...env, DATABASE_URL: url, DEMO_MODE: 'true', DEMO_PASSWORD: password, SESSION_COOKIE_NAME: 'sb_practice', COOKIE_SECURE: 'false',
    WEB_PORT: process.env.PRACTICE_WEB_PORT || '3200', API_PORT: process.env.PRACTICE_API_PORT || '4200',
  };
  run(process.execPath, ['dist/demo/seed.cli.js', 'practice'], { cwd: path.join(root, 'apps/api'), env: { ...process.env, ...settings } });
  await writeSheet(url, password, settings.WEB_PORT);
  return { ...settings, ACCESS_SHEET: path.relative(root, sheet) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ACCESS_SHEET } = await preparePractice();
  log(`Practice workspaces are ready. Sign-in details: ${ACCESS_SHEET}\n  Start them with: npm run practice`);
}
