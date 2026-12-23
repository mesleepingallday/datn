import type { Train } from '@vr/core';
import { createDb, migrate, seedDataset, type Db, type Station, type StationInput } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resolveStation } from '../src/stations';

const stations: StationInput[] = [
  { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', province: 'Hà Nội', lat: 21.0245, lng: 105.8412, facilities: [] },
  { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', province: 'Đà Nẵng', lat: 16.0718, lng: 108.2093, facilities: ['wifi'], aliases: ['Central'] },
  { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', province: 'TP. Hồ Chí Minh', lat: 10.782, lng: 106.6772, facilities: [], aliases: ['TP HCM', 'Hồ Chí Minh'] },
  { code: 'HUE', nameVi: 'Huế', nameEn: 'Hue', province: 'Thừa Thiên Huế', lat: 16.4583, lng: 107.5741, facilities: [], aliases: ['Central'] },
  { code: 'HP', nameVi: 'Hải Phòng', nameEn: 'Hai Phong', province: 'Hải Phòng', lat: 20.8561, lng: 106.6836, facilities: [] },
  { code: 'DHO', nameVi: 'Đồng Hới', nameEn: 'Dong Hoi', province: 'Quảng Bình', lat: 17.4602, lng: 106.6011, facilities: [] },
  { code: 'DLE', nameVi: 'Đồng Lê', nameEn: 'Dong Le', province: 'Quảng Bình', lat: 17.8846, lng: 106.0221, facilities: [] },
];

const ALL = stations.length;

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

let app: ReturnType<typeof createApp>;
let db: Db;

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, { stations, trains });
  app = createApp(db);
}, 30_000);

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
    expect((await get('/stations')).body).toHaveLength(ALL);
    expect((await get('/stations?q=')).body).toHaveLength(ALL);
  });

  it('matches English names, aliases, and ignores spaces', async () => {
    expect(codes((await get('/stations?q=Hanoi')).body)).toEqual(['HN']);
    expect(codes((await get('/stations?q=danang')).body)).toEqual(['DN']);
    expect(codes((await get('/stations?q=tphcm')).body)).toEqual(['SG']);
    expect(codes((await get(`/stations?q=${encodeURIComponent('Hồ Chí')}`)).body)).toEqual(['SG']);
  });

  it('returns aliases on each station', async () => {
    expect((await get('/stations/SG')).body.aliases).toEqual(['TP HCM', 'Hồ Chí Minh']);
    expect((await get('/stations/HN')).body.aliases).toEqual([]);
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

  it('rejects empty or whitespace lat/lng/limit instead of reading them as 0', async () => {
    for (const q of ['lat=&lng=', 'lat=%20&lng=%20', 'lat=16&lng=', 'lat=16&lng=108&limit=']) {
      const r = await get(`/stations/nearest?${q}`);
      expect(r.status, q).toBe(400);
      expect(r.body.error.code).toBe('INVALID_QUERY');
    }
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

describe('GET /trains', () => {
  it('lists train codes and names, sorted by code', async () => {
    const own = await createDb('pglite:memory');
    await migrate(own);
    const mk = (code: string): Train => ({ ...trains[0]!, code, nameVi: `Tàu ${code}`, nameEn: `Train ${code}` });
    await seedDataset(own, { stations, trains: [mk('SE2'), mk('SE10'), mk('SE1')] });
    const res = await createApp(own).request('/trains');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { code: string; nameVi: string; nameEn: string }[];
    expect(body.map((t) => t.code)).toEqual(['SE1', 'SE10', 'SE2']);
    expect(body[0]).toEqual({ code: 'SE1', nameVi: 'Tàu SE1', nameEn: 'Train SE1', lineId: 'BN' });
  });
});

describe('GET /trains/:code', () => {
  it('returns a train with stops', async () => {
    const { status, body } = await get('/trains/SE1');
    expect(status).toBe(200);
    expect(body.stops).toHaveLength(3);
  });

  it('normalizes spaces, dashes and case in the code', async () => {
    for (const code of ['SE 1', 'se-1', ' se1 ', 'Se - 1']) {
      const r = await get(`/trains/${encodeURIComponent(code)}`);
      expect(r.status, code).toBe(200);
      expect(r.body.code).toBe('SE1');
    }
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
    expect(body[0].boardingDate).toBe('2026-12-01');
    expect(body[0].departLocal).toBe('2026-12-01 19:00');
    expect(body[0].arriveLocal).toBe('2026-12-03 05:00');
  });

  it('accepts English names and aliases', async () => {
    const { status, body } = await get('/search?from=Hanoi&to=TP%20HCM&date=2026-12-01');
    expect(status).toBe(200);
    expect(body.map((j: any) => j.trainCode)).toEqual(['SE1']);
  });

  it('400s with candidates on an ambiguous station', async () => {
    const { status, body } = await get(`/search?from=${encodeURIComponent('Đồng')}&to=SG&date=2026-12-01`);
    expect(status).toBe(400);
    expect(body.error.code).toBe('AMBIGUOUS_STATION');
    expect(body.error.candidates).toEqual([
      { code: 'DHO', nameVi: 'Đồng Hới', nameEn: 'Dong Hoi' },
      { code: 'DLE', nameVi: 'Đồng Lê', nameEn: 'Dong Le' },
    ]);
  });

  it('accepts names and lowercase codes', async () => {
    const { body } = await get(`/search?from=${encodeURIComponent('Hà Nội')}&to=sg&date=2026-12-01`);
    expect(body[0].trainCode).toBe('SE1');
  });

  it('decodes + as a space in query values (URLSearchParams style)', async () => {
    const { status, body } = await get('/search?from=H%C3%A0+N%E1%BB%99i&to=SG&date=2026-12-01');
    expect(status).toBe(200);
    expect(body.map((j: any) => j.trainCode)).toEqual(['SE1']);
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

describe('GET /network', () => {
  it('lists served stations north to south with km', async () => {
    const { status, body } = await get('/network');
    expect(status).toBe(200);
    expect(body.line.map((s: any) => [s.code, s.km])).toEqual([
      ['HN', 0],
      ['DN', 791],
      ['SG', 1726],
    ]);
  });
});

describe('GET /stations/:code/trains', () => {
  it('lists calls, upper-casing the code', async () => {
    const { status, body } = await get('/stations/dn/trains');
    expect(status).toBe(200);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ trainCode: 'SE1', originCode: 'HN', terminusCode: 'SG', depMin: 8 * 60 + 10 });
  });

  it('returns an empty list for a station nobody serves', async () => {
    expect(await get('/stations/HP/trains')).toEqual({ status: 200, body: [] });
  });

  it('404s on unknown stations', async () => {
    const { status, body } = await get('/stations/XXX/trains');
    expect(status).toBe(404);
    expect(body.error.code).toBe('STATION_NOT_FOUND');
  });
});

describe('CORS', () => {
  it('allows any origin for public reads', async () => {
    const res = await app.request('/health', { headers: { Origin: 'https://example.org' } });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('echoes an allowlisted web origin so it can send cookies', async () => {
    const res = await app.request('/health', { headers: { Origin: 'http://localhost:8081' } });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:8081');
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
  const found = async (input: string) => {
    const r = await resolveStation(db, input);
    return r.kind === 'found' ? r.station.code : r.kind;
  };
  const candidates = async (input: string) => {
    const r = await resolveStation(db, input);
    return r.kind === 'ambiguous' ? r.candidates.map((s) => s.code) : r.kind;
  };

  it('resolves code, name, and unique prefix', async () => {
    expect(await found('dn')).toBe('DN');
    expect(await found('Đà Nẵng')).toBe('DN');
    expect(await found('sai')).toBe('SG');
  });

  it('resolves English names and aliases, accent- and space-insensitively', async () => {
    expect(await found('Hanoi')).toBe('HN');
    expect(await found('Ha Noi')).toBe('HN');
    expect(await found('danang')).toBe('DN');
    expect(await found('Sai Gon')).toBe('SG');
    expect(await found('tp hcm')).toBe('SG');
    expect(await found('TPHCM')).toBe('SG');
    expect(await found('Ho Chi Minh')).toBe('SG');
  });

  it('prefers an exact code over a name prefix', async () => {
    expect(await found('HUE')).toBe('HUE');
    expect(await found('hp')).toBe('HP');
  });

  it('reports ambiguous prefixes and exact-tier ties with candidates', async () => {
    // 'h' also prefixes SG's alias "Hồ Chí Minh".
    expect(await candidates('h')).toEqual(['HN', 'HP', 'HUE', 'SG']);
    expect(await candidates('Đồng')).toEqual(['DHO', 'DLE']);
    expect(await candidates('central')).toEqual(['DN', 'HUE']);
  });

  it('returns none for unknown or blank input', async () => {
    expect(await found('zzz')).toBe('none');
    expect(await found('  ')).toBe('none');
  });
});
