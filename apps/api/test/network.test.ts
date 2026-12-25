// Two rail lines in one service: the North–South line, with a network train on it, and Phan Thiết
// (km from Phan Thiết, no km markers).
import { trackFromStations, type LinePoint, type RailLine, type Train } from '@vr/core';
import { createDb, insertRunEvents, migrate, seedDataset, type Db } from '@vr/db';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { runTool } from '../src/assistant/tools';
import { DATE, insertScript, SE3, SE4, stations as mainStations, vn } from './live-fixtures';

const place = (code: string, nameVi: string, lat: number, lng: number) => ({
  code,
  nameVi,
  nameEn: nameVi,
  province: nameVi,
  lat,
  lng,
  facilities: [],
  aliases: [],
});
const stations = [
  ...mainStations.map((s) => ({ ...s, aliases: [] })),
  place('LCO', 'Lăng Cô', 16.23, 108.08),
  place('PTH', 'Phan Thiết', 10.93, 108.1),
  place('LKH', 'Long Khánh', 10.94, 107.24),
];

/** Huế 07:00 · Lăng Cô 08:20–08:30 · Đà Nẵng 10:00, daily. */
const HD1: Train = {
  code: 'HĐ1',
  nameVi: 'HĐ1',
  nameEn: 'HĐ1',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'HUE', seq: 1, dayOffset: 0, arrMin: null, depMin: 420, km: 0 },
    { stationCode: 'LCO', seq: 2, dayOffset: 0, arrMin: 500, depMin: 510, km: 67 },
    { stationCode: 'DNA', seq: 3, dayOffset: 0, arrMin: 600, depMin: null, km: 103 },
  ],
};
/** Phan Thiết 08:00 · Sài Gòn 12:00 without a stop, daily but Sundays. */
const SPT1: Train = {
  code: 'SPT1',
  nameVi: 'SPT1',
  nameEn: 'SPT1',
  lineId: 'PT',
  operatingDays: 0b0111111,
  stops: [
    { stationCode: 'PTH', seq: 1, dayOffset: 0, arrMin: null, depMin: 480, km: 0 },
    { stationCode: 'SGO', seq: 2, dayOffset: 0, arrMin: 720, depMin: null, km: 185 },
  ],
};

const BN: RailLine = {
  id: 'BN',
  nameVi: 'Hà Nội – Sài Gòn',
  nameEn: 'Ha Noi – Sai Gon',
  shortVi: 'Bắc–Nam',
  shortEn: 'North–South',
  kmMarkers: true,
  timetableDate: '2026-12-01',
};
const PT: RailLine = {
  id: 'PT',
  nameVi: 'Phan Thiết – Sài Gòn',
  nameEn: 'Phan Thiet – Sai Gon',
  shortVi: 'Phan Thiết',
  shortEn: 'Phan Thiet',
  kmMarkers: false,
  timetableDate: '2026-12-02',
};
const BN_KM = { HNO: 0, VIN: 319, HUE: 688, LCO: 755, DNA: 791, NTR: 1315, SGO: 1726 };
const onLine = (km: Record<string, number>) => Object.entries(km).map(([code, at]) => ({ code, km: at }));
const BN_TRACK = trackFromStations(
  onLine(BN_KM).map(({ code, km }) => ({ ...stations.find((s) => s.code === code)!, km })),
);
const PT_TRACK: LinePoint[] = [
  { lat: 10.93, lng: 108.1, km: 0 },
  { lat: 10.9400004, lng: 107.1234567, km: 100.12345 },
  { lat: 10.78121, lng: 106.6772, km: 185 },
];

async function networkDb(synced: Train[] = [SE3, SE4]): Promise<Db> {
  const db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, {
    stations,
    trains: synced,
    network: {
      trains: [HD1, SPT1],
      lines: [
        { ...BN, stations: onLine(BN_KM) },
        // No train of the line stops at Long Khánh.
        { ...PT, stations: onLine({ PTH: 0, LKH: 108, SGO: 185 }) },
      ],
      tracks: { BN: BN_TRACK, PT: PT_TRACK },
    },
  });
  return db;
}

const NOW = vn('2026-12-11 09:40');
let t = NOW;
beforeEach(() => {
  t = NOW;
});

let db: Db;
let plain: ReturnType<typeof createApp>;
let scripted: ReturnType<typeof createApp>;
beforeAll(async () => {
  const [a, b] = await Promise.all([networkDb(), networkDb()]);
  db = a;
  await insertRunEvents(db, [
    { id: 'p1', trainCode: 'SPT1', serviceDate: '2026-12-11', at: vn('2026-12-11 09:00'), kind: 'stop', expectedResumeAt: vn('2026-12-11 09:30') },
    { id: 'p2', trainCode: 'SPT1', serviceDate: '2026-12-11', at: vn('2026-12-11 09:30'), kind: 'resume' },
  ]);
  await insertScript(b);
  plain = createApp(a, { now: () => t });
  scripted = createApp(b, { now: () => t });
}, 60_000);

const get = async (path: string, app = plain) => {
  const res = await app.request(path);
  return { status: res.status, body: (await res.json()) as any };
};
const live = (local: string, app = scripted) => get(`/live?at=${vn(local).toISOString()}`, app);
const runOf = (body: any, code: string, date = DATE) =>
  body.runs.find((r: any) => r.trainCode === code && r.serviceDate === date);

describe('GET /network with several lines', () => {
  it('keeps line and track for the North–South table and adds every line', async () => {
    const { body } = await get('/network');
    expect(body.line.map((s: any) => s.code)).toEqual(['HNO', 'VIN', 'HUE', 'DNA', 'NTR', 'SGO']);
    expect(body.track).toEqual(BN_TRACK.map((p) => [p.lng, p.lat]));
    expect(body.lines.map(({ stations: _s, track: _t, ...line }: any) => line)).toEqual([BN, PT]);
  });

  it('lists the stations a train of the line calls at, and rounds the track', async () => {
    const [bn, pt] = (await get('/network')).body.lines;
    expect(bn.stations.map((s: any) => [s.code, s.km])).toEqual(Object.entries(BN_KM));
    expect(pt.stations.map((s: any) => [s.code, s.km])).toEqual([['PTH', 0], ['SGO', 185]]);
    expect(pt.stations[0]).toMatchObject({ nameVi: 'Phan Thiết', lat: 10.93 });
    expect(pt.track).toEqual([
      [108.1, 10.93, 0],
      [107.12346, 10.94, 100.123],
      [106.6772, 10.78121, 185],
    ]);
  });
});

it('keeps the km of the line when a synced train ends mid-line', async () => {
  // Sài Gòn → Đà Nẵng: its last stop is not at km 0.
  const SE22: Train = { ...SE4, code: 'SE22', stops: SE4.stops.slice(0, 3) };
  const own = createApp(await networkDb([SE3, SE4, SE22]), { now: () => t });
  expect((await get('/network', own)).body.line).toEqual((await get('/network')).body.line);
  expect(runOf((await get('/live', own)).body, 'SE3')).toEqual(runOf((await get('/live')).body, 'SE3'));
}, 30_000);

describe('live runs with several lines', () => {
  it('places every train on its own line, with its motion', async () => {
    const { body } = await get('/live');
    expect(body.at).toBe(body.now);
    expect(body.runs.map((r: any) => `${r.trainCode}:${r.lineId}`)).toEqual(['HĐ1:BN', 'SE3:BN', 'SE4:BN', 'SPT1:PT']);
    expect(runOf(body, 'HĐ1', '2026-12-11')).toMatchObject({
      prev: { code: 'LCO', km: 755 },
      next: { code: 'DNA', km: 791 },
      kmLabel: 'Km 783+000',
      motion: { toKm: 791, toAt: vn('2026-12-11 10:00').toISOString() },
    });
    // An hour run, half an hour stopped, ten minutes run: 70 of 240 minutes.
    const spt1 = runOf(body, 'SPT1', '2026-12-11');
    expect(spt1).toMatchObject({
      km: 53.958,
      kmLabel: null,
      delayMin: 30,
      prev: { code: 'PTH', km: 0 },
      next: { code: 'SGO', km: 185 },
      motion: { toKm: 185, toAt: vn('2026-12-11 12:30').toISOString() },
    });
    expect(spt1.lat).toBeCloseTo(10.935, 3);
    expect(spt1.lng).toBeCloseTo(107.574, 2);
  });

  it('gives no motion to a stopped run', async () => {
    expect(runOf((await get('/live', scripted)).body, 'SE3')).toMatchObject({ phase: 'stopped', motion: null });
  });

  it('answers /trains/:code/live and /runs for a network train, however its Đ is written', async () => {
    for (const code of ['HĐ1', 'H\u00d01', 'h\u00f0 1']) {
      const path = `/trains/${encodeURIComponent(code)}`;
      expect((await get(path)).body.code, code).toBe('HĐ1');
      expect((await get(`${path}/live`)).body, code).toMatchObject({ trainCode: 'HĐ1', lineId: 'BN', phase: 'running' });
      expect((await get(`${path}/runs`)).body.runs, code).toMatchObject([{ serviceDate: '2026-12-11' }]);
    }
  });

  it('names no km marker in a notice about a line without them', async () => {
    const { body } = await get('/notices?since=2026-12-11T00:00:00Z');
    expect(body.map((n: any) => n.trainCode)).toEqual(['SPT1', 'SPT1']);
    expect(body[0].titleVi).toBe('SPT1 đang dừng giữa Phan Thiết và Sài Gòn');
    expect(JSON.stringify(body)).not.toContain('Km ');
  });

  it('places incidents on the North–South line', async () => {
    expect((await get('/incidents/inc-1', scripted)).body).toMatchObject({
      kmLabel: 'Km 765+200',
      prevStationCode: 'LCO',
      nextStationCode: 'DNA',
      affectedRuns: [{ trainCode: 'SE3', lineId: 'BN' }],
    });
  });
});

describe('lists of trains', () => {
  it('give the line of each train', async () => {
    expect((await get('/trains')).body.map((x: any) => [x.code, x.lineId])).toEqual([
      ['HĐ1', 'BN'],
      ['SE3', 'BN'],
      ['SE4', 'BN'],
      ['SPT1', 'PT'],
    ]);
    expect((await get('/stations/PTH/trains')).body).toEqual([
      expect.objectContaining({ trainCode: 'SPT1', lineId: 'PT', operatingDays: 0b0111111 }),
    ]);
  });
});

describe('GET /live?at=', () => {
  it('in the past shows the feed of that moment, with now the server clock', async () => {
    const { status, body } = await live('2026-12-11 08:30');
    expect(status).toBe(200);
    expect(body).toMatchObject({ now: NOW.toISOString(), at: vn('2026-12-11 08:30').toISOString(), incidents: [] });
    expect(runOf(body, 'SE3')).toMatchObject({ phase: 'running', status: 'delayed', delayMin: 10, incidentIds: [] });
  });

  it('in the future keeps a run stopped until its resume estimate, then moves it', async () => {
    // Known at 09:40: stopped at 09:00 with 10 min of delay, expected to restart at 10:50.
    const before = (await live('2026-12-11 10:49')).body;
    expect(runOf(before, 'SE3')).toMatchObject({ phase: 'stopped', delayMin: 119 });
    expect(before.incidents).toMatchObject([{ id: 'inc-1', stage: 'handling' }]);
    // The feed's own restart, stored at 10:10, would give 80.
    for (const at of ['2026-12-11 10:50', '2026-12-11 12:00']) {
      expect(runOf((await live(at)).body, 'SE3'), at).toMatchObject({ phase: 'running', delayMin: 120 });
    }
  });

  it('in the future keeps a run stopped that has no resume estimate', async () => {
    t = vn('2026-12-11 09:05');
    expect(runOf((await live('2026-12-11 12:00')).body, 'SE3')).toMatchObject({ phase: 'stopped', delayMin: 190 });
  });

  it('in the future lets a run held at its origin leave at the estimate', async () => {
    const own = await networkDb();
    await insertRunEvents(own, [
      { id: 'h1', trainCode: 'SPT1', serviceDate: '2026-12-11', at: vn('2026-12-11 07:30'), kind: 'stop', expectedResumeAt: vn('2026-12-11 08:45') },
    ]);
    const app = createApp(own, { now: () => vn('2026-12-11 07:40') });
    expect(runOf((await live('2026-12-11 08:30', app)).body, 'SPT1', '2026-12-11')).toBeUndefined();
    expect(runOf((await live('2026-12-11 09:00', app)).body, 'SPT1', '2026-12-11')).toMatchObject({ phase: 'running', delayMin: 45 });
  }, 30_000);

  it('never shows what is stored ahead of the clock', async () => {
    const own = await networkDb();
    t = vn('2026-12-11 07:50'); // the script starts at 08:00
    const unscripted = createApp(own, { now: () => t });
    for (const at of ['2026-12-11 08:30', '2026-12-11 09:40', '2026-12-11 11:00']) {
      const { body } = await live(at);
      expect(body, at).toEqual((await live(at, unscripted)).body);
      expect(body.incidents, at).toEqual([]);
      expect(runOf(body, 'SE3'), at).toMatchObject({ phase: 'running', delayMin: 0, incidentIds: [] });
    }
    t = vn('2026-12-11 09:00');
    expect(runOf((await live('2026-12-11 09:40')).body, 'SE3')).toMatchObject({ phase: 'stopped', incidentIds: ['inc-1'] });
  }, 30_000);

  it('400s more than 24 h away, either side', async () => {
    const off = (ms: number) => get(`/live?at=${new Date(+NOW + ms).toISOString()}`);
    const day = 24 * 60 * 60 * 1000;
    for (const ms of [day, -day]) expect((await off(ms)).status).toBe(200);
    for (const ms of [day + 1, -day - 1]) {
      const r = await off(ms);
      expect([r.status, r.body.error.code]).toEqual([400, 'TIME_OUT_OF_RANGE']);
    }
  });

  it('400s a malformed at', async () => {
    for (const at of ['', 'tomorrow', '2026-12-11', '2026-02-30T00:00:00Z']) {
      const r = await get(`/live?at=${at}`);
      expect([r.status, r.body.error.code], at).toEqual([400, 'INVALID_QUERY']);
    }
  });
});

describe('the assistant on another line', () => {
  const ctx = { today: '2026-12-11', now: NOW, demo: false, publishesNews: true };

  it('train_status names the line, and leaves out the km where it has no markers', async () => {
    const spt1 = await runTool(db, 'train_status', { code: 'SPT1' }, ctx);
    expect(spt1).toMatchObject({ line: 'Phan Thiết – Sài Gòn', section: { prev: 'Phan Thiết', next: 'Sài Gòn' } });
    expect(spt1).not.toHaveProperty('kmLabel');
    expect(await runTool(db, 'train_status', { code: 'H\u00d01' }, ctx)).toMatchObject({
      train: 'HĐ1',
      line: 'Hà Nội – Sài Gòn',
      kmLabel: 'Km 783+000',
    });
  });

  it('get_station gives the operating days of a train that is not daily', async () => {
    const { calls } = (await runTool(db, 'get_station', { code_or_name: 'SGO' }, ctx)) as any;
    const of = (code: string) => calls.find((c: any) => c.train === code);
    expect(of('SPT1')).toMatchObject({ operatingDays: 'Mon, Tue, Wed, Thu, Fri, Sat' });
    expect(of('SE3')).not.toHaveProperty('operatingDays');
  });
});
