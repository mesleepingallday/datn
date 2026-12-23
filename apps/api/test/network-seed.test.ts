// The whole curated network, seeded into an in-memory PGlite: what the API gives for trains
// that start mid-line or run on another line, and what a timetable sync leaves alone.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb, listNetworkLines, listTrains, migrate, readCurated, seedDataset, visibleRunEvents, type Db } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DemoClock } from '../src/clock';
import { syncTimetable } from '../src/ingest/timetable';

const curated = readCurated(fileURLToPath(new URL('../../../data/curated/', import.meta.url)));
if (!curated.ok) throw new Error(curated.errors.join('\n'));
const { data } = curated;
const NORTH_SOUTH = data.trains.map((t) => t.code).sort();

async function networkDb(dataset: Parameters<typeof seedDataset>[1] = data): Promise<Db> {
  const db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, dataset);
  return db;
}

describe('the API with the whole network', () => {
  let app: ReturnType<typeof createApp>;
  // Every train of the network runs on a Monday, and most are under way at 10:00.
  const now = new Date('2026-12-28T10:00:00+07:00');

  beforeAll(async () => {
    app = createApp(await networkDb(), { now: () => now });
  }, 60_000);

  const get = async (path: string) => {
    const res = await app.request(path);
    expect(res.status, path).toBe(200);
    return (await res.json()) as any;
  };
  const search = async (from: string, to: string) => get(`/search?from=${from}&to=${to}&date=2026-12-28`);
  const journey = async (code: string) => {
    const { stops } = data.network.trains.find((t) => t.code === code)!;
    const [first, last] = [stops[0]!, stops.at(-1)!];
    const found = (await search(first.stationCode, last.stationCode)).find((j: any) => j.trainCode === code);
    return { first, last, found };
  };

  // HĐ1 and SNT1 start in the middle of the North–South line; the others are on each other line.
  it.each(['HĐ1', 'HĐ2', 'SNT1', 'SNT2', 'SP3', 'HP1', 'MR1', 'QT1', 'SPT1', 'SE29'])('finds the journey of %s', async (code) => {
    const { first, last, found } = await journey(code);
    expect(found).toMatchObject({
      serviceDate: '2026-12-28',
      from: { stationCode: first.stationCode, depMin: first.depMin },
      to: { stationCode: last.stationCode, arrMin: last.arrMin },
      durationMin: last.dayOffset * 1440 + last.arrMin! - first.depMin!,
    });
    expect(found.distanceKm).toBeCloseTo(last.km, 3);
  });

  it('gives a train that starts mid-line on the page of its first station', async () => {
    const calls = await get('/stations/HUE/trains');
    expect(calls.find((c: any) => c.trainCode === 'HĐ1')).toMatchObject({
      lineId: 'BN',
      originCode: 'HUE',
      terminusCode: 'DNA',
      arrMin: null,
      dayOffset: 0,
    });
  });

  it('gives trains of every line on the page of Hà Nội', async () => {
    const calls = (await get('/stations/HNO/trains')) as { lineId: string }[];
    expect([...new Set(calls.map((c) => c.lineId))].sort()).toEqual(['BN', 'DD', 'HP', 'LC', 'TN']);
  });

  it('gives the North–South line as before on /network, and all seven lines', async () => {
    const { line, track, lines } = await get('/network');
    const main = data.network.lines.find((l) => l.id === 'BN')!;
    const km = new Map(main.stations.map((s) => [s.code, s.km]));
    expect(line).toHaveLength(38);
    for (const s of line) expect(s.km, s.code).toBeCloseTo(km.get(s.code)!, 3);
    expect(track).toEqual(data.network.tracks.BN!.map((p) => [p.lng, p.lat]));

    expect(lines.map((l: any) => l.id)).toEqual(['BN', 'LC', 'HP', 'DD', 'TN', 'PT', 'QN']);
    expect(lines[0].stations).toHaveLength(42);
    for (const l of lines) expect(l.track, l.id).toHaveLength(data.network.tracks[l.id]!.length);
  });

  it('answers /trains/:code/live for each of the 72 trains', async () => {
    const codes = (await get('/trains')).map((t: any) => t.code);
    expect(codes).toHaveLength(72);
    const everyDay = codes.filter((code: string) => code !== 'SP9'); // Mondays only
    for (const code of everyDay) {
      const run = await get(`/trains/${encodeURIComponent(code)}/live`);
      expect(run.kmLabel === null, code).toBe(['PT', 'QN'].includes(run.lineId));
    }
  });

  const runAt = async (local: string, code: string) => {
    const at = new Date(`${local}:00+07:00`).toISOString();
    return (await get(`/live?at=${at}`)).runs.find((r: any) => r.trainCode === code);
  };

  it('has SP3 standing at Yên Bái at 01:57', async () => {
    expect(await runAt('2026-12-29T01:57', 'SP3')).toMatchObject({
      serviceDate: '2026-12-28',
      lineId: 'LC',
      status: 'on_time',
      atStationCode: 'YBA',
      km: 155,
      kmLabel: 'Km 155+000',
      motion: { toKm: 155, toAt: '2026-12-28T19:00:00.000Z' },
    });
  });

  it('has HĐ1 between Lăng Cô and Đà Nẵng at 09:30', async () => {
    const run = await runAt('2026-12-28T09:30', 'HĐ1');
    expect(run).toMatchObject({ lineId: 'BN', atStationCode: null, prev: { code: 'LCO' }, next: { code: 'DNA' }, motion: { toKm: 791 } });
    expect(run.lat).toBeGreaterThan(16.05);
    expect(run.lat).toBeLessThan(16.25);
  });

  it('has SE1–SE10 where they are without the other trains', async () => {
    const { stations, trains, network } = data;
    const alone = createApp(await networkDb({ stations, trains, track: network.tracks.BN! }), { now: () => now });
    // The other trains' stations split some sections.
    const bare = ({ prev: _p, next: _n, ...run }: any) => run;
    const before = ((await (await alone.request('/live')).json()) as any).runs.map(bare);
    const after = (await get('/live')).runs.map(bare).filter((r: any) => NORTH_SOUTH.includes(r.trainCode));
    expect(before.length).toBeGreaterThan(5);
    expect(after).toEqual(before);
  }, 60_000);
});

it('runs the demo scenario with the network trains it stops, whatever a synced train that ends mid-line does, and resets it', async () => {
  const start = async (db: Db) => {
    const app = createApp(db, { clock: new DemoClock(), opsKey: 'k' });
    const res = await app.request('/ops/scenario/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ops-key': 'k' },
      body: JSON.stringify({ id: 'hai-van' }),
    });
    expect(res.status).toBe(200);
    const { steps } = (await res.json()) as any;
    const { incidents } = (await (await app.request('/live')).json()) as any;
    const codes = [...new Set((await visibleRunEvents(db, FAR)).map((e) => e.trainCode))].sort();
    const reset = await app.request('/ops/scenario/reset', { method: 'POST', headers: { 'x-ops-key': 'k' } });
    expect(reset.status).toBe(200);
    expect(await visibleRunEvents(db, FAR)).toEqual([]);
    return { steps, codes, incidents: incidents.map((i: any) => i.km) };
  };
  const FAR = new Date('9999-01-01T00:00:00Z');
  const { stations, trains, network } = data;
  const alone = await networkDb({ stations, trains, track: network.tracks.BN! });
  const three = await start(alone);
  expect(three.codes).toEqual(['SE1', 'SE2', 'SE4']);
  const expected = await start(await networkDb());
  expect(expected.codes).toEqual(['SE1', 'SE17', 'SE2', 'SE24', 'SE4']);
  expect(expected.incidents).toEqual(three.incidents);
  expect(expected.steps.filter((s: any) => !/^SE(17|24) /.test(s.titleEn))).toEqual(three.steps);
  expect(expected.steps).toHaveLength(three.steps.length + 3);

  const se2 = trains.find((t) => t.code === 'SE2')!;
  const SE22 = { ...se2, code: 'SE22', stops: se2.stops.slice(0, se2.stops.findIndex((s) => s.stationCode === 'DNA') + 1) };
  expect(await start(await networkDb({ ...data, trains: [...trains, SE22] }))).toEqual(expected);
}, 60_000);

describe('the timetable sync with the whole network', () => {
  const raw = (dir: 'L' | 'C') => readFileSync(new URL(`../../../data/raw/giotaugiave/banggiotau-${dir}.json`, import.meta.url), 'utf8');

  it('applies a changed North–South table and leaves every network train, line and track', async () => {
    const db = await networkDb();
    const others = await listTrains(db, { source: 'network' });
    const lines = await listNetworkLines(db);
    expect(others).toHaveLength(data.network.trains.length);

    const table = JSON.parse(raw('L'));
    table.rows.find((r: any) => r.maGa === 'HUE').gioTaus.SE1.gioDi = '10:59:00';
    const changed = JSON.stringify(table);
    const sync = () =>
      syncTimetable({ db, fetchText: async (url) => (url.endsWith('/L') ? changed : raw('C')), now: () => now });
    const now = new Date('2026-12-28T10:00:00+07:00');

    const first = await sync();
    expect(first).toMatchObject({ outcome: 'candidate', diff: { added: [], removed: [], changed: [{ trainCode: 'SE1' }] } });
    expect(await sync()).toEqual({ outcome: 'applied', diff: first.diff });

    const synced = await listTrains(db, { source: 'thongnhat' });
    expect(synced.map((t) => t.code).sort()).toEqual(NORTH_SOUTH);
    expect(synced.find((t) => t.code === 'SE1')!.stops.find((s) => s.stationCode === 'HUE')!.depMin).toBe(10 * 60 + 59);
    expect(await listTrains(db, { source: 'network' })).toEqual(others);
    expect(await listNetworkLines(db)).toEqual(lines);
    expect(await sync()).toEqual({ outcome: 'unchanged' });
  }, 60_000);
});
