// Safe to repeat: keeps .env values, existing data and your edits.
import path from 'node:path';
import { ensureDb } from './db.mjs';
import { bin, fillEnv, log, migrate, root, run, secret } from './lib.mjs';

fillEnv({ JWT_SECRET: secret(), OFFER_LINK_SECRET: secret() });
const env = await ensureDb();
log('Generating the Prisma client');
run(process.execPath, [bin('prisma'), 'generate'], { cwd: path.join(root, 'apps/api'), stdio: ['ignore', 'ignore', 'inherit'] });
log('Applying migrations');
migrate(env.DATABASE_URL);
log('Building the API');
run(process.execPath, [bin('@nestjs/cli:nest'), 'build'], { cwd: path.join(root, 'apps/api') });
log('Seeding the demo studio if it is missing');
run(process.execPath, ['dist/demo/seed.cli.js'], { cwd: path.join(root, 'apps/api') });
log('Ready. Run "npm run dev" and open http://localhost:' + (env.WEB_PORT || 3000));
