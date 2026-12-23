import type { Train } from '@vr/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyTimetable,
  createDb,
  findVersion,
  insertVersion,
  listNetworkLines,
  listStations,
  listTrains,
  migrate,
  seedDataset,
  upsertSource,
  type Db,
} from '../src/index';
import * as fixtures from './network-fixtures';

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

  describe('with trains of both sources', () => {
    const { mainTrains, network, stations, train: trainOn } = fixtures;
    const apply = (trains: Train[]) => db.transaction((tx) => applyTimetable(tx, { stations, trains }));
    const places = async () => (await listNetworkLines(db)).find((l) => l.id === 'BN')!.stations.map((s) => [s.code, s.km]);

    beforeEach(() => seedDataset(db, { stations, trains: mainTrains, network }));

    it('replaces the North–South trains and leaves the others, the lines and the tracks', async () => {
      const others = await listTrains(db, { source: 'network' });
      const lines = await listNetworkLines(db);
      // SE2 is gone, SE3 is new, SE1 no longer calls at BBB.
      const next = [trainOn('SE1', 'BN', [['AAA', 0], ['DDD', 1700]]), trainOn('SE3', 'BN', [['AAA', 0], ['BBB', 300], ['DDD', 1700]])];
      await apply(next);

      expect(await listTrains(db, { source: 'thongnhat' })).toMatchObject(next.map(({ code, stops }) => ({ code, stops })));
      expect(await listTrains(db, { source: 'network' })).toEqual(others);
      expect(await listNetworkLines(db)).toEqual(lines);
    });

    it('adds and moves main line stations, and never removes one', async () => {
      await apply([trainOn('SE1', 'BN', [['AAA', 0], ['EEE', 50], ['DDD', 1701]])]);
      expect(await places()).toEqual([['AAA', 0], ['EEE', 50], ['BBB', 300], ['CCC', 800], ['DDD', 1701]]);
      expect((await listNetworkLines(db)).find((l) => l.id === 'HP')!.stations.map((s) => s.km)).toEqual([0, 100]);
    });

    it('takes over a train that the network had', async () => {
      const taken = trainOn('HĐ1', 'BN', [['AAA', 0], ['CCC', 800], ['DDD', 1700]]);
      await apply([...mainTrains, taken]);
      const own = await listTrains(db, { source: 'thongnhat' });
      expect(own.find((t) => t.code === 'HĐ1')?.stops).toEqual(taken.stops);
      expect((await listTrains(db, { source: 'network' })).map((t) => t.code)).toEqual(['HP1']);
    });
  });
});
