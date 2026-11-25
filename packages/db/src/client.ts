import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate as drizzleMigrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema';

export type Db = ReturnType<typeof drizzle<typeof schema, PGlite>>;

const DEFAULT_URL = 'pglite:.data/pglite';

export async function createDb(url: string = process.env.DATABASE_URL || DEFAULT_URL): Promise<Db> {
  let dataDir: string | undefined;
  if (url === 'pglite:memory' || url === 'memory://') {
    dataDir = undefined;
  } else if (url.startsWith('pglite:') && url.length > 'pglite:'.length) {
    dataDir = url.slice('pglite:'.length);
    mkdirSync(dirname(dataDir), { recursive: true });
  } else {
    throw new Error(`Unsupported DATABASE_URL: ${url} (M1 supports pglite:<path> and pglite:memory only)`);
  }
  const client = new PGlite(dataDir);
  await client.waitReady;
  return drizzle(client, { schema });
}

export async function migrate(db: Db): Promise<void> {
  await drizzleMigrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
}
