import type { Train } from '@vr/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyTimetable,
  createDb,
  findVersion,
  insertVersion,
  listStations,
  listTrains,
  migrate,
  seedDataset,
  upsertSource,
  type Db,
} from '../src/index';

const station = (code: string) => ({
  code,
  nameVi: `Ga ${code}`,
  nameEn: `${code} Station`,
  province: 'P',
  lat: 16,
  lng: 107,
  facilities: [] as string[],
});

const train = (to: string): Train => ({
  code: 'T1',
  nameVi: 'T1',
  nameEn: 'T1',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'AAA', seq: 1, dayOffset: 0, arrMin: null, depMin: 600, km: 0 },
    { stationCode: to, seq: 2, dayOffset: 0, arrMin: 700, depMin: null, km: 100 },
  ],
});

const version = { id: 'v1', sourceId: 's', contentHash: 'h', status: 'candidate' } as const;
const at = new Date('2026-12-22T00:00:00Z');

let db: Db;

beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await upsertSource(db, { id: 's', name: 'S', kind: 'timetable', url: 'https://example.test' });
  await seedDataset(db, {
    stations: [{ ...station('AAA'), facilities: ['wifi'], aliases: ['Alpha'] }, { ...station('BBB'), aliases: ['Beta'] }],
    trains: [train('BBB')],
  });
}, 30_000);

describe('applyTimetable', () => {
  it('keeps the facilities and aliases that the new data does not specify', async () => {
    await db.transaction((tx) =>
      applyTimetable(tx, { stations: [station('AAA'), { ...station('BBB'), aliases: ['Bee'] }], trains: [train('BBB')] }),
    );
    expect(await listStations(db)).toMatchObject([
      { code: 'AAA', facilities: ['wifi'], aliases: ['Alpha'] },
      { code: 'BBB', facilities: [], aliases: ['Beta', 'Bee'] },
    ]);
  });

  it('never deletes a station', async () => {
    const before = await listStations(db);
    await db.transaction((tx) => applyTimetable(tx, { stations: [station('AAA'), station('CCC')], trains: [train('CCC')] }));
    expect((await listStations(db)).filter((s) => s.code !== 'CCC')).toEqual(before);
  });

  it('rolls back together with the version rows when the data cannot be written', async () => {
    const before = await listTrains(db);
    await expect(
      db.transaction(async (tx) => {
        await insertVersion(tx, { ...version, fetchedAt: at, lastSeenAt: at });
        // ZZZ is not a station: the stop violates its foreign key.
        await applyTimetable(tx, { stations: [station('AAA'), station('BBB')], trains: [train('ZZZ')] });
      }),
    ).rejects.toThrow();
    expect(await listTrains(db)).toEqual(before);
    expect(await db.transaction((tx) => findVersion(tx, 's', 'candidate'))).toBeNull();
  });
});
