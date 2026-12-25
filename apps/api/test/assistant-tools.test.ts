import type { Train } from '@vr/core';
import { createDb, migrate, seedDataset, type Db, type StationInput } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { runTool, toolDecls, tools } from '../src/assistant/tools';

const stations: StationInput[] = [
  { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', province: 'Hà Nội', lat: 21.0245, lng: 105.8412, facilities: ['wc', 'waiting room'] },
  { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', province: 'Đà Nẵng', lat: 16.0718, lng: 108.2093, facilities: [], aliases: ['Central'] },
  { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', province: 'TP. Hồ Chí Minh', lat: 10.782, lng: 106.6772, facilities: [] },
  { code: 'HUE', nameVi: 'Huế', nameEn: 'Hue', province: 'Thừa Thiên Huế', lat: 16.4583, lng: 107.5741, facilities: [], aliases: ['Central'] },
];

const trains: Train[] = [
  {
    code: 'SE1',
    nameVi: 'Thống Nhất SE1',
    nameEn: 'Reunification SE1',
    lineId: 'BN',
    operatingDays: 127,
    stops: [
      { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 19 * 60, km: 0 },
      { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: 8 * 60, depMin: 8 * 60 + 10, km: 791 },
      { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: 5 * 60, depMin: null, km: 1726 },
    ],
  },
  {
    // Mon, Wed, Fri. DN publishes a departure only.
    code: 'SE3',
    nameVi: 'SE3',
    nameEn: 'SE3',
    lineId: 'BN',
    operatingDays: 0b10101,
    stops: [
      { stationCode: 'HUE', seq: 1, dayOffset: 0, arrMin: null, depMin: 6 * 60, km: 0 },
      { stationCode: 'DN', seq: 2, dayOffset: 0, arrMin: null, depMin: 9 * 60, km: 103 },
      { stationCode: 'SG', seq: 3, dayOffset: 1, arrMin: 4 * 60 + 30, depMin: null, km: 1038 },
    ],
  },
];

const ctx = { today: '2026-12-02', now: new Date('2026-12-02T05:00:00Z'), demo: false, publishesNews: true }; // a Wednesday

let db: Db;
beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, { stations, trains });
}, 30_000);

describe('search_trains', () => {
  it('returns compact journeys with VN local times', async () => {
    expect(await runTool(db, 'search_trains', { from: 'ha noi', to: 'SG', date: '2026-12-02' }, ctx)).toEqual({
      from: { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi' },
      to: { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon' },
      date: '2026-12-02',
      journeys: [
        {
          train: 'SE1',
          departDate: '2026-12-02',
          departTime: '19:00',
          arriveDate: '2026-12-04',
          arriveTime: '05:00',
          durationMin: 34 * 60,
          arrivalIsEstimate: false,
          distanceKm: 1726,
          intermediateStops: 1,
        },
      ],
    });
  });

  it('defaults the date to ctx.today and flags estimated arrivals', async () => {
    const r = (await runTool(db, 'search_trains', { from: 'Hue', to: 'Da Nang' }, ctx)) as {
      date: string;
      journeys: Array<Record<string, unknown>>;
    };
    expect(r.date).toBe('2026-12-02');
    expect(r.journeys).toEqual([
      expect.objectContaining({ train: 'SE3', departTime: '06:00', arriveTime: '09:00', arrivalIsEstimate: true }),
    ]);
  });

  it('adds a note when no train runs that day', async () => {
    const r = await runTool(db, 'search_trains', { from: 'HUE', to: 'DN', date: '2026-12-03' }, ctx);
    expect(r).toMatchObject({ journeys: [], note: expect.stringMatching(/no direct train/i) });
  });

  it('returns candidates for an ambiguous station', async () => {
    expect(await runTool(db, 'search_trains', { from: 'Central', to: 'SG' }, ctx)).toEqual({
      error: {
        code: 'AMBIGUOUS_STATION',
        message: expect.stringContaining('ambiguous'),
        candidates: [
          { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang' },
          { code: 'HUE', nameVi: 'Huế', nameEn: 'Hue' },
        ],
      },
    });
  });

  it('passes through service errors', async () => {
    expect(await runTool(db, 'search_trains', { from: 'Nowhere', to: 'SG' }, ctx)).toEqual({
      error: { code: 'STATION_NOT_FOUND', message: 'Station not found: Nowhere' },
    });
    expect(await runTool(db, 'search_trains', { from: 'HN', to: 'SG', date: '2026-02-30' }, ctx)).toMatchObject({
      error: { code: 'INVALID_DATE' },
    });
  });

  it('rejects invalid args', async () => {
    const r = await runTool(db, 'search_trains', { from: 'HN' }, ctx);
    expect(r).toEqual({ error: { code: 'INVALID_ARGS', message: expect.stringContaining('to') } });
  });
});

describe('get_train', () => {
  it('returns the timetable with station names and HH:mm times', async () => {
    expect(await runTool(db, 'get_train', { code: 'se 1' }, ctx)).toEqual({
      code: 'SE1',
      nameVi: 'Thống Nhất SE1',
      nameEn: 'Reunification SE1',
      operatingDays: 'daily',
      stops: [
        { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', dayOffset: 0, arr: null, dep: '19:00', km: 0 },
        { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', dayOffset: 1, arr: '08:00', dep: '08:10', km: 791 },
        { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', dayOffset: 2, arr: '05:00', dep: null, km: 1726 },
      ],
    });
  });

  it('spells out non-daily operating days', async () => {
    expect(await runTool(db, 'get_train', { code: 'SE3' }, ctx)).toMatchObject({ operatingDays: 'Mon, Wed, Fri' });
  });

  it('reports TRAIN_NOT_FOUND', async () => {
    expect(await runTool(db, 'get_train', { code: 'XX9' }, ctx)).toEqual({
      error: { code: 'TRAIN_NOT_FOUND', message: 'Train not found' },
    });
  });
});

describe('get_station', () => {
  it('returns the station and its calls', async () => {
    expect(await runTool(db, 'get_station', { code_or_name: 'da nang' }, ctx)).toEqual({
      code: 'DN',
      nameVi: 'Đà Nẵng',
      nameEn: 'Da Nang',
      province: 'Đà Nẵng',
      facilities: [],
      calls: [
        { train: 'SE1', origin: 'HN', terminus: 'SG', dayOffset: 1, arr: '08:00', dep: '08:10' },
        { train: 'SE3', origin: 'HUE', terminus: 'SG', dayOffset: 0, arr: null, dep: '09:00', operatingDays: 'Mon, Wed, Fri' },
      ],
    });
  });

  it('includes facilities', async () => {
    expect(await runTool(db, 'get_station', { code_or_name: 'HN' }, ctx)).toMatchObject({
      facilities: ['wc', 'waiting room'],
    });
  });

  it('returns candidates for an ambiguous name', async () => {
    expect(await runTool(db, 'get_station', { code_or_name: 'Central' }, ctx)).toMatchObject({
      error: { code: 'AMBIGUOUS_STATION', candidates: [{ code: 'DN' }, { code: 'HUE' }] },
    });
  });
});

describe('nearest_stations', () => {
  it('ranks stations by distance with a default limit of 3', async () => {
    const r = (await runTool(db, 'nearest_stations', { lat: 21.03, lng: 105.85 }, ctx)) as {
      stations: Array<{ code: string; nameVi: string; nameEn: string; distanceKm: number }>;
    };
    expect(r.stations.map((s) => s.code)).toEqual(['HN', 'HUE', 'DN']);
    expect(r.stations[0]).toEqual({ code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', distanceKm: expect.any(Number) });
    expect(r.stations[0]!.distanceKm).toBeLessThan(2);
  });

  it('applies limit', async () => {
    const r = await runTool(db, 'nearest_stations', { lat: 10.78, lng: 106.68, limit: 1 }, ctx);
    expect(r).toMatchObject({ stations: [{ code: 'SG' }] });
  });

  it('rejects out-of-range coordinates', async () => {
    expect(await runTool(db, 'nearest_stations', { lat: 200, lng: 0 }, ctx)).toMatchObject({
      error: { code: 'INVALID_ARGS' },
    });
  });
});

describe('booking_link', () => {
  it('returns the official site and echoes the trip', async () => {
    expect(await runTool(db, 'booking_link', { from: 'HN', to: 'SG', date: '2026-12-05' }, ctx)).toEqual({
      url: 'https://dsvn.vn',
      from: 'HN',
      to: 'SG',
      date: '2026-12-05',
      note: expect.stringContaining('dsvn.vn'),
    });
  });

  it('works with no args', async () => {
    expect(await runTool(db, 'booking_link', {}, ctx)).toEqual({ url: 'https://dsvn.vn', note: expect.any(String) });
  });
});

describe('runTool', () => {
  it('reports an unknown tool', async () => {
    expect(await runTool(db, 'buy_ticket', {}, ctx)).toEqual({
      error: { code: 'UNKNOWN_TOOL', message: expect.stringContaining('buy_ticket') },
    });
  });

  it('rejects non-object args', async () => {
    expect(await runTool(db, 'get_train', 'SE1', ctx)).toMatchObject({ error: { code: 'INVALID_ARGS' } });
  });
});

describe('toolDecls', () => {
  it('declares all seven tools', () => {
    expect(toolDecls().map((d) => d.name)).toEqual([
      'search_trains',
      'get_train',
      'get_station',
      'nearest_stations',
      'booking_link',
      'train_status',
      'incidents',
    ]);
    expect(tools).toHaveLength(7);
  });

  it('produces plain Gemini-friendly JSON schemas with required fields', () => {
    const byName = Object.fromEntries(toolDecls().map((d) => [d.name, d]));
    expect(byName.search_trains!.parameters).toEqual({
      type: 'object',
      properties: {
        from: { type: 'string', minLength: 1, description: expect.stringMatching(/name.*alias or code/) },
        to: { type: 'string', minLength: 1, description: expect.stringMatching(/name.*alias or code/) },
        date: { type: 'string', description: expect.stringMatching(/YYYY-MM-DD.*today/s) },
      },
      required: ['from', 'to'],
    });
    expect(byName.get_train!.parameters).toMatchObject({ required: ['code'] });
    expect(byName.get_station!.parameters).toMatchObject({ required: ['code_or_name'] });
    expect(byName.nearest_stations!.parameters).toMatchObject({ required: ['lat', 'lng'] });
    expect(byName.booking_link!.parameters).not.toHaveProperty('required');
    expect(byName.train_status!.parameters).toEqual({
      type: 'object',
      properties: {
        code: { type: 'string', minLength: 1, description: expect.stringMatching(/Train code/) },
        date: { type: 'string', description: expect.stringMatching(/YYYY-MM-DD/) },
      },
      required: ['code'],
    });
    expect(byName.incidents!.parameters).toEqual({
      type: 'object',
      properties: { active: { type: 'boolean', description: expect.any(String) } },
    });
    for (const d of toolDecls()) {
      expect(d.description.length).toBeGreaterThan(20);
      const json = JSON.stringify(d.parameters);
      expect(json).not.toContain('$schema');
      expect(json).not.toContain('additionalProperties');
      for (const p of Object.values(d.parameters.properties as Record<string, { description?: string }>)) {
        expect(p.description).toBeTruthy();
      }
    }
  });
});
