import type { Train } from '@vr/core';
import { asc } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, listStations, migrate, seedDataset, stations, trainStops, trains, type Db } from '../src/index';

const station = (code: string, aliases?: string[]) => ({
  code,
  nameVi: `Ga ${code}`,
  nameEn: `${code} Station`,
  province: 'P',
  lat: 16,
  lng: 107,
  facilities: [],
  ...(aliases ? { aliases } : {}),
});

const train = (code: string, codes: string[]): Train => ({
  code,
  nameVi: code,
  nameEn: code,
  lineId: 'BN',
  operatingDays: 127,
  stops: codes.map((stationCode, i) => ({
    stationCode,
    seq: i + 1,
    dayOffset: 0,
    arrMin: i === 0 ? null : 600 + i * 60,
    depMin: i === codes.length - 1 ? null : 600 + i * 60 + 5,
    km: i * 100,
  })),
});

const fixtureA = {
  stations: [station('AAA', ['Alpha']), station('BBB'), station('CCC'), station('OLD')],
  trains: [train('T1', ['AAA', 'BBB', 'CCC']), train('T2', ['AAA', 'OLD'])],
};

// B drops station OLD, train T2, and T1's middle stop BBB.
const fixtureB = {
  stations: [station('AAA', ['Alpha']), station('BBB'), station('CCC')],
  trains: [train('T1', ['AAA', 'CCC'])],
};

let db: Db;

beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
}, 30_000);

describe('seedDataset', () => {
  it('stores aliases, defaulting to []', async () => {
    await seedDataset(db, fixtureA);
    const list = await listStations(db);
    expect(list.find((s) => s.code === 'AAA')?.aliases).toEqual(['Alpha']);
    expect(list.find((s) => s.code === 'BBB')?.aliases).toEqual([]);
  });

  it('removes stations, trains and stops that are no longer in the dataset', async () => {
    await seedDataset(db, fixtureA);
    await seedDataset(db, fixtureB);

    expect((await db.select().from(stations).orderBy(asc(stations.code))).map((s) => s.code)).toEqual([
      'AAA',
      'BBB',
      'CCC',
    ]);
    expect((await db.select().from(trains)).map((t) => t.code)).toEqual(['T1']);
    const stops = await db.select().from(trainStops).orderBy(asc(trainStops.trainCode), asc(trainStops.seq));
    // T2's stops are gone, and kept train T1 lost its BBB stop.
    expect(stops.map((s) => `${s.trainCode}:${s.stationCode}`)).toEqual(['T1:AAA', 'T1:CCC']);
  });

  it('is idempotent', async () => {
    await seedDataset(db, fixtureA);
    await seedDataset(db, fixtureA);
    expect(await db.select().from(trainStops)).toHaveLength(5);
    expect(await db.select().from(stations)).toHaveLength(4);
  });
});
