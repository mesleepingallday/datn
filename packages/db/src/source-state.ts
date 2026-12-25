import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from './client';
import { sources } from './schema';

/** A data source with the outcome of its latest fetch attempts. */
export type SourceState = typeof sources.$inferSelect;

/** Adds a source or updates its description. The attempt columns are left as they are. */
export async function upsertSource(db: Db, s: Pick<SourceState, 'id' | 'name' | 'kind' | 'url'>): Promise<void> {
  const description = { name: s.name, kind: s.kind, url: s.url };
  await db
    .insert(sources)
    .values({ id: s.id, ...description })
    .onConflictDoUpdate({ target: sources.id, set: description });
}

/** Records one fetch attempt. `error` is null when it succeeded. Throws for an unknown source. */
export async function recordAttempt(db: Db, id: string, at: Date, error: string | null): Promise<void> {
  const outcome =
    error === null
      ? { lastSuccessAt: at, lastError: null, failures: 0 }
      : { lastError: error, failures: sql`${sources.failures} + 1` };
  const updated = await db
    .update(sources)
    .set({ lastAttemptAt: at, ...outcome })
    .where(eq(sources.id, id))
    .returning({ id: sources.id });
  if (updated.length === 0) throw new Error(`Unknown source: ${id}`);
}

export async function listSourceStates(db: Db): Promise<SourceState[]> {
  return db.select().from(sources).orderBy(asc(sources.id));
}
