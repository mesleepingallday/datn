import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A copy of the migrations that stops before the one numbered `idx`, to set up a database as it was then. */
export function migrationsBefore(idx: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'vr-drizzle-'));
  cpSync(join(import.meta.dirname, '../drizzle'), dir, { recursive: true });
  const file = join(dir, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(file, 'utf8')) as { entries: { idx: number }[] };
  writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx < idx) }));
  return dir;
}
