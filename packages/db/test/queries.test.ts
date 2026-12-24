import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDb,
  getStation,
  getTrain,
  listStations,
  listTrains,
  loadTrainsServing,
  migrate,
  resolvePgliteDir,
  stations,
  trainStops,
  trains,
  type Db,
} from '../src/index';

let db: Db;

beforeEach(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await db.insert(stations).values([
    { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', nameSearch: 'ha noi', province: 'Hà Nội', lat: 21.02, lng: 105.84 },
    { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', nameSearch: 'sai gon', province: 'TP.HCM', lat: 10.78, lng: 106.67, facilities: ['wifi'] },
  ]);
  await db.insert(trains).values({ code: 'SE1', nameVi: 'SE1', nameEn: 'SE1', type: 'SE' });
  await db.insert(trainStops).values([
    { trainCode: 'SE1', seq: 2, stationCode: 'SG', dayOffset: 1, arrMin: 300, depMin: null, km: 1726 },
    { trainCode: 'SE1', seq: 1, stationCode: 'HN', dayOffset: 0, arrMin: null, depMin: 1170, km: 0 },
  ]);
}, 30_000);

describe('queries', () => {
  it('lists all trains with stops in seq order', async () => {
    const list = await listTrains(db);
    expect(list.map((t) => t.code)).toEqual(['SE1']);
    expect(list[0]?.stops.map((s) => s.stationCode)).toEqual(['HN', 'SG']);
  });

  it('lists stations with defaults', async () => {
    const list = await listStations(db);
    expect(list).toHaveLength(2);
    expect(list.find((s) => s.code === 'HN')?.facilities).toEqual([]);
    expect(list.find((s) => s.code === 'SG')?.facilities).toEqual(['wifi']);
  });

  it('getStation returns null for unknown code', async () => {
    expect(await getStation(db, 'NOPE')).toBeNull();
    expect((await getStation(db, 'HN'))?.nameEn).toBe('Hanoi');
  });

  it('getTrain returns stops ordered by seq in core shape', async () => {
    const t = await getTrain(db, 'SE1');
    expect(t).toEqual({
      code: 'SE1',
      nameVi: 'SE1',
      nameEn: 'SE1',
      lineId: 'BN',
      operatingDays: 127,
      stops: [
        { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 1170, km: 0 },
        { stationCode: 'SG', seq: 2, dayOffset: 1, arrMin: 300, depMin: null, km: 1726 },
      ],
    });
    expect(await getTrain(db, 'NOPE')).toBeNull();
  });

  it('loadTrainsServing returns trains stopping at both, in order', async () => {
    const r = await loadTrainsServing(db, 'HN', 'SG');
    expect(r.map((t) => t.code)).toEqual(['SE1']);
    expect(r[0]?.stops).toHaveLength(2);
    expect(await loadTrainsServing(db, 'HN', 'XX')).toEqual([]);
  });

  it('createDb rejects unsupported urls', async () => {
    await expect(createDb('postgres://x/y')).rejects.toThrow(/postgres:\/\/x\/y/);
  });
});

describe('resolvePgliteDir', () => {
  const root = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
  it('anchors relative and default paths at the repo root', () => {
    expect(resolvePgliteDir('pglite:.data/pglite')).toBe(resolve(root, '.data/pglite'));
    delete process.env.DATABASE_URL;
    expect(resolvePgliteDir()).toBe(resolve(root, '.data/pglite'));
  });
  it('returns null for memory and keeps absolute paths', () => {
    expect(resolvePgliteDir('pglite:memory')).toBeNull();
    expect(resolvePgliteDir('memory://')).toBeNull();
    expect(resolvePgliteDir(`pglite:${resolve(root, 'x/y')}`)).toBe(resolve(root, 'x/y'));
  });
});
