import { AppConfig } from '../core/config';
import { Database } from '../core/database';
import { seedIfMissing } from './seed';

/** node dist/demo/seed.cli.js [practice]. "practice" adds all five workspaces and needs a practice or test database. */
async function main() {
  const config = new AppConfig();
  if (!config.demoMode) return console.log('DEMO_MODE is off: no practice workspace was created.');
  const all = process.argv[2] === 'practice';
  const target = new URL(config.databaseUrl);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname);
  if (all && !(local && /practice|test/.test(target.pathname))) {
    throw new Error('Practice workspaces are created only in a local database whose name contains "practice" or "test".');
  }
  const db = new Database(config);
  try {
    const created = await seedIfMissing(db, config.demoPassword, all);
    console.log(created.length ? `Created ${created.join(', ')}` : 'The workspaces already exist. Your data was kept.');
  } finally {
    await db.$disconnect();
  }
}
main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
