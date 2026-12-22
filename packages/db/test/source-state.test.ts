import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDb,
  listSourceStates,
  migrate,
  recordAttempt,
  timetableVersions,
  upsertSource,
  type Db,
} from '../src/index';

const source = { id: 'dsvn', name: 'DSVN', kind: 'timetable', url: 'https://example.test/a' } as const;
const at = (hour: number) => new Date(Date.UTC(2026, 11, 22, hour));

let db: Db;

beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await upsertSource(db, source);
}, 30_000);

describe('source state', () => {
  it('starts with no attempts', async () => {
    expect(await listSourceStates(db)).toEqual([
      { ...source, lastAttemptAt: null, lastSuccessAt: null, lastError: null, failures: 0 },
    ]);
  });

  it('counts failures in a row and clears them on success', async () => {
    await recordAttempt(db, 'dsvn', at(1), 'timeout');
    await recordAttempt(db, 'dsvn', at(2), 'HTTP 500');
    expect((await listSourceStates(db))[0]).toMatchObject({
      lastAttemptAt: at(2),
      lastSuccessAt: null,
      lastError: 'HTTP 500',
      failures: 2,
    });

    await recordAttempt(db, 'dsvn', at(3), null);
    expect((await listSourceStates(db))[0]).toMatchObject({
      lastAttemptAt: at(3),
      lastSuccessAt: at(3),
      lastError: null,
      failures: 0,
    });
  });

  it('keeps the last success time when a later attempt fails', async () => {
    await recordAttempt(db, 'dsvn', at(1), null);
    await recordAttempt(db, 'dsvn', at(2), 'timeout');
    expect((await listSourceStates(db))[0]).toMatchObject({ lastSuccessAt: at(1), failures: 1 });
  });

  it('refuses to record an attempt for an unknown source', async () => {
    await expect(recordAttempt(db, 'nope', at(1), null)).rejects.toThrow('Unknown source: nope');
  });

  it('upsertSource updates the description and keeps the state', async () => {
    await recordAttempt(db, 'dsvn', at(1), 'timeout');
    await upsertSource(db, { ...source, name: 'DSVN timetable', url: 'https://example.test/b' });
    expect(await listSourceStates(db)).toEqual([
      {
        ...source,
        name: 'DSVN timetable',
        url: 'https://example.test/b',
        lastAttemptAt: at(1),
        lastSuccessAt: null,
        lastError: 'timeout',
        failures: 1,
      },
    ]);
  });
});

describe('timetable versions', () => {
  const version = (id: string, status: 'active' | 'superseded') => ({
    id,
    sourceId: 'dsvn',
    contentHash: id,
    status,
    fetchedAt: at(1),
    lastSeenAt: at(1),
  });

  it('allows only one active row', async () => {
    await db.insert(timetableVersions).values([version('a', 'superseded'), version('b', 'superseded')]);
    await db.insert(timetableVersions).values(version('c', 'active'));
    await expect(db.insert(timetableVersions).values(version('d', 'active'))).rejects.toMatchObject({
      cause: { message: expect.stringContaining('timetable_versions_one_active_idx') },
    });
  });
});
