import type { Train } from '@vr/core';
import { createDb, migrate, seedDataset, type Db, type StationInput } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { nearestStations, searchTrips, stationDetail, trainByCode } from '../src/services';

const stations: StationInput[] = [
  { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', province: 'Hà Nội', lat: 21.0245, lng: 105.8412, facilities: [] },
  { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', province: 'Đà Nẵng', lat: 16.0718, lng: 108.2093, facilities: [], aliases: ['Central'] },
  { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', province: 'TP. Hồ Chí Minh', lat: 10.782, lng: 106.6772, facilities: [] },
  { code: 'HUE', nameVi: 'Huế', nameEn: 'Hue', province: 'Thừa Thiên Huế', lat: 16.4583, lng: 107.5741, facilities: [], aliases: ['Central'] },
];

const trains: Train[] = [
  {
    code: 'SE1',
    nameVi: 'SE1',
    nameEn: 'SE1',
    lineId: 'BN',
    operatingDays: 127,
    stops: [
      { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 19 * 60, km: 0 },
      { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: 8 * 60, depMin: 8 * 60 + 10, km: 791 },
      { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: 5 * 60, depMin: null, km: 1726 },
    ],
  },
];

let db: Db;
beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, { stations, trains });
}, 30_000);

describe('searchTrips', () => {
  it('returns journeys and resolved stations, accepting names', async () => {
    const r = await searchTrips(db, { from: 'ha noi', to: 'sai gon', date: '2026-12-02' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.from.code).toBe('HN');
    expect(r.value.to.code).toBe('SG');
    expect(r.value.date).toBe('2026-12-02');
    expect(r.value.journeys).toHaveLength(1);
  });

  it('defaults the date', async () => {
    const r = await searchTrips(db, { from: 'HN', to: 'SG' });
    expect(r.ok && r.value.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('reports INVALID_DATE', async () => {
    expect(await searchTrips(db, { from: 'HN', to: 'SG', date: '2026-13-45' })).toEqual({
      ok: false, code: 'INVALID_DATE', message: 'date must be a valid YYYY-MM-DD',
    });
  });

  it('reports STATION_NOT_FOUND', async () => {
    expect(await searchTrips(db, { from: 'Nowhere', to: 'SG' })).toEqual({
      ok: false, code: 'STATION_NOT_FOUND', message: 'Station not found: Nowhere',
    });
  });

  it('reports AMBIGUOUS_STATION with candidates', async () => {
    const r = await searchTrips(db, { from: 'Central', to: 'SG' });
    expect(r).toMatchObject({ ok: false, code: 'AMBIGUOUS_STATION' });
    if (!r.ok) expect(r.candidates?.map((c) => c.code)).toEqual(['DN', 'HUE']);
  });

  it('reports SAME_STATION', async () => {
    expect(await searchTrips(db, { from: 'HN', to: 'hanoi' })).toMatchObject({ ok: false, code: 'SAME_STATION' });
  });
});

describe('trainByCode', () => {
  it('normalizes the code', async () => {
    for (const c of ['SE1', 'SE 1', 'se-1']) {
      const r = await trainByCode(db, c);
      expect(r.ok && r.value.code).toBe('SE1');
    }
  });

  it('reports TRAIN_NOT_FOUND', async () => {
    expect(await trainByCode(db, 'XX9')).toEqual({ ok: false, code: 'TRAIN_NOT_FOUND', message: 'Train not found' });
  });
});

describe('stationDetail', () => {
  it('resolves by code or name and lists calls', async () => {
    for (const input of ['DN', 'da nang']) {
      const r = await stationDetail(db, input);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.value.station.code).toBe('DN');
        expect(r.value.calls.map((c) => c.trainCode)).toEqual(['SE1']);
      }
    }
  });

  it('reports not found and ambiguous', async () => {
    expect(await stationDetail(db, 'Nowhere')).toMatchObject({ ok: false, code: 'STATION_NOT_FOUND' });
    expect(await stationDetail(db, 'Central')).toMatchObject({ ok: false, code: 'AMBIGUOUS_STATION' });
  });
});

describe('nearestStations', () => {
  it('ranks by distance, rounds to 0.1 km and applies limit', async () => {
    const r = await nearestStations(db, 21.03, 105.85, 2);
    expect(r.map((s) => s.code)).toEqual(['HN', 'HUE']);
    expect(r[0]!.distanceKm).toBeLessThan(2);
    expect(Math.round(r[1]!.distanceKm * 10)).toBe(r[1]!.distanceKm * 10);
  });
});
