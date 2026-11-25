import type { Train } from '@vr/core';
import { createDb, migrate, seedDataset, type Db, type Station, type StationInput } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resolveStation } from '../src/stations';

const stations: StationInput[] = [
  { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', province: 'Hà Nội', lat: 21.0245, lng: 105.8412, facilities: [] },
  { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', province: 'Đà Nẵng', lat: 16.0718, lng: 108.2093, facilities: ['wifi'] },
  { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', province: 'TP. Hồ Chí Minh', lat: 10.782, lng: 106.6772, facilities: [] },
  { code: 'HUE', nameVi: 'Huế', nameEn: 'Hue', province: 'Thừa Thiên Huế', lat: 16.4583, lng: 107.5741, facilities: [] },
  { code: 'HP', nameVi: 'Hải Phòng', nameEn: 'Hai Phong', province: 'Hải Phòng', lat: 20.8561, lng: 106.6836, facilities: [] },
];

const trains: Train[] = [
  {
    code: 'SE1',
    nameVi: 'SE1',
    nameEn: 'SE1',
    operatingDays: 127,
    stops: [
      { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 19 * 60, km: 0 },
      { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: 8 * 60, depMin: 8 * 60 + 10, km: 791 },
      { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: 5 * 60, depMin: null, km: 1726 },
    ],
  },
];

let app: ReturnType<typeof createApp>;
let db: Db;

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, { stations, trains });
  app = createApp(db);
});

const get = async (path: string) => {
  const res = await app.request(path);
  return { status: res.status, body: (await res.json()) as any };
};

const codes = (list: Station[]) => list.map((s) => s.code);

describe('seedDataset', () => {
  it('is idempotent', async () => {
    await seedDataset(db, { stations, trains });
    const { body } = await get('/trains/SE1');
    expect(body.stops).toHaveLength(3);
  });
});

describe('GET /health', () => {
  it('returns ok', async () => {
    expect(await get('/health')).toEqual({ status: 200, body: { ok: true } });
  });
});

describe('GET /stations', () => {
  it('matches unaccented queries', async () => {
    expect(codes((await get('/stations?q=ha noi')).body)).toContain('HN');
  });

  it('matches accented queries', async () => {
    expect(codes((await get(`/stations?q=${encodeURIComponent('Hà Nội')}`)).body)).toContain('HN');
  });

  it('matches exact codes and substrings', async () => {
    expect(codes((await get('/stations?q=hn')).body)).toContain('HN');
    expect(codes((await get('/stations?q=nang')).body)).toEqual(['DN']);
  });

  it('returns everything for an empty q', async () => {
    expect((await get('/stations')).body).toHaveLength(5);
    expect((await get('/stations?q=')).body).toHaveLength(5);
  });
});

describe('GET /stations/nearest', () => {
  it('puts the closest station first with a rounded distance', async () => {
    const { body } = await get('/stations/nearest?lat=16.07&lng=108.21');
    expect(body).toHaveLength(3);
    expect(body[0].code).toBe('DN');
    expect(body[0].distanceKm).toBe(Math.round(body[0].distanceKm * 10) / 10);
    expect(body[0].distanceKm).toBeLessThan(1);
  });

  it('honours limit', async () => {
    expect((await get('/stations/nearest?lat=16&lng=108&limit=1')).body).toHaveLength(1);
  });

  it('requires numeric lat and lng', async () => {
    const r = await get('/stations/nearest?lat=abc');
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('INVALID_QUERY');
    expect((await get('/stations/nearest')).status).toBe(400);
  });

  it('rejects an out-of-range limit', async () => {
    expect((await get('/stations/nearest?lat=1&lng=1&limit=21')).status).toBe(400);
  });
});

describe('GET /stations/:code', () => {
  it('returns a station', async () => {
    const { status, body } = await get('/stations/DN');
    expect(status).toBe(200);
    expect(body.nameVi).toBe('Đà Nẵng');
  });

  it('404s on unknown codes', async () => {
    const { status, body } = await get('/stations/ZZ');
    expect(status).toBe(404);
    expect(body.error.code).toBe('STATION_NOT_FOUND');
  });
});

describe('GET /trains/:code', () => {
  it('returns a train with stops', async () => {
    const { status, body } = await get('/trains/SE1');
    expect(status).toBe(200);
    expect(body.stops).toHaveLength(3);
  });

  it('404s on unknown trains', async () => {
    const { status, body } = await get('/trains/NOPE');
    expect(status).toBe(404);
    expect(body.error.code).toBe('TRAIN_NOT_FOUND');
  });
});

describe('GET /search', () => {
  it('finds SE1 with ISO instants', async () => {
    const { status, body } = await get('/search?from=HN&to=SG&date=2026-12-01');
    expect(status).toBe(200);
    expect(body).toHaveLength(1);
    expect(body[0].trainCode).toBe('SE1');
    expect(body[0].departAt).toBe('2026-12-01T12:00:00.000Z');
    expect(body[0].arriveAt).toBe('2026-12-02T22:00:00.000Z');
  });

  it('accepts names and lowercase codes', async () => {
    const { body } = await get(`/search?from=${encodeURIComponent('Hà Nội')}&to=sg&date=2026-12-01`);
    expect(body[0].trainCode).toBe('SE1');
  });

  it('defaults date to today without erroring', async () => {
    expect((await get('/search?from=HN&to=SG')).status).toBe(200);
  });

  it('400s on the same station', async () => {
    const { status, body } = await get('/search?from=HN&to=HN&date=2026-12-01');
    expect(status).toBe(400);
    expect(body.error.code).toBe('SAME_STATION');
  });

  it('400s on invalid dates, before anything else', async () => {
    for (const date of ['2026-13-01', '2026-02-30', 'tomorrow']) {
      const { status, body } = await get(`/search?from=ZZ&to=ZZ&date=${date}`);
      expect(status).toBe(400);
      expect(body.error.code).toBe('INVALID_DATE');
    }
  });

  it('404s on unknown stations, before SAME_STATION', async () => {
    const { status, body } = await get('/search?from=ZZ&to=ZZ&date=2026-12-01');
    expect(status).toBe(404);
    expect(body.error.code).toBe('STATION_NOT_FOUND');
  });

  it('400s on missing params', async () => {
    const { status, body } = await get('/search?date=2026-12-01');
    expect(status).toBe(400);
    expect(body.error.code).toBe('INVALID_QUERY');
  });
});

describe('unknown errors', () => {
  it('hide internals behind a 500', async () => {
    const broken = createApp({
      select() {
        throw new Error('secret stack detail');
      },
    } as unknown as Db);
    const res = await broken.request('/stations');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'INTERNAL', message: 'Internal error' } });
  });
});

describe('resolveStation', () => {
  it('resolves code, name, and unique prefix', async () => {
    expect((await resolveStation(db, 'dn'))?.code).toBe('DN');
    expect((await resolveStation(db, 'Đà Nẵng'))?.code).toBe('DN');
    expect((await resolveStation(db, 'sai'))?.code).toBe('SG');
  });

  it('refuses ambiguous prefixes and unknowns', async () => {
    expect(await resolveStation(db, 'h')).toBeNull(); // Hà Nội, Huế, Hải Phòng
    expect(await resolveStation(db, 'zzz')).toBeNull();
    expect(await resolveStation(db, '  ')).toBeNull();
  });
});
