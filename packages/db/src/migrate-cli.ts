import { resolve } from 'node:path';
import { createDb, migrate } from './client';

// pnpm runs scripts inside the package dir; resolve the default against where it was invoked (repo root).
const url = process.env.DATABASE_URL || `pglite:${resolve(process.env.INIT_CWD ?? process.cwd(), '.data/pglite')}`;
const db = await createDb(url);
await migrate(db);
console.log('migrations applied');
