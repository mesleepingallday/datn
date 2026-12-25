import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate as drizzleMigrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema';

export type Db = ReturnType<typeof drizzle<typeof schema, PGlite>>;

/** The handle a `db.transaction` callback gets. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const DEFAULT_URL = 'pglite:.data/pglite';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * Maps a DATABASE_URL to a PGlite data dir: null for in-memory, otherwise an
 * absolute path. Relative paths anchor at the repo root, never at cwd.
 */
export function resolvePgliteDir(url: string = process.env.DATABASE_URL || DEFAULT_URL): string | null {
  if (url === 'pglite:memory' || url === 'memory://') return null;
  if (url.startsWith('pglite:') && url.length > 'pglite:'.length) {
    return resolve(REPO_ROOT, url.slice('pglite:'.length));
  }
  throw new Error(`Unsupported DATABASE_URL: ${url} (M1 supports pglite:<path> and pglite:memory only)`);
}

export async function createDb(url?: string): Promise<Db> {
  const dataDir = resolvePgliteDir(url);
  if (dataDir) mkdirSync(dirname(dataDir), { recursive: true });
  const client = new PGlite(dataDir ?? undefined);
  await client.waitReady;
  return drizzle(client, { schema });
}

export async function migrate(db: Db): Promise<void> {
  await drizzleMigrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
}
