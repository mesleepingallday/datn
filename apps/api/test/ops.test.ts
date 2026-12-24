// Scenario controls (/ops/*) on the curated timetable, in memory only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatVnLocal } from '@vr/core';
import {
  createDb,
  getDemoClock,
  incidents,
  incidentUpdates,
  lineStations,
  migrate,
  railLines,
  seedDataset,
  stations,
  storedScenarioId,
  trains,
  trainStops,
  validateDataset,
  visibleIncidents,
  visibleRunEvents,
  type Db,
} from '@vr/db';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { DemoClock, loadClock } from '../src/clock';
import { LiveBus, type BusEvent } from '../src/live/bus';
import { insertNews, vn } from './live-fixtures';

const dir = fileURLToPath(new URL('../../../data/curated/', import.meta.url));
const read = (name: string): unknown => JSON.parse(readFileSync(`${dir}${name}`, 'utf8'));
const dataset = validateDataset(read('stations.json'), read('trains.json'));
if (!dataset.ok) throw new Error(`curated dataset is invalid:\n${dataset.errors.join('\n')}`);

async function curatedDb(): Promise<Db> {
  const db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, dataset.ok ? dataset.data : { stations: [], trains: [] });
  return db;
}

const KEY = 'test-ops-key';
const hm = (iso: string) => formatVnLocal(new Date(iso)).slice(11);
const FAR = new Date('9999-01-01T00:00:00Z');

async function call(app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown, key: string | null = KEY) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key !== null) headers['x-ops-key'] = key;
  const init: RequestInit = body === undefined ? { method, headers } : { method, headers, body: JSON.stringify(body) };
  const res = await app.request(path, init);
  return { status: res.status, body: (await res.json()) as any };
}

/** Notices per step (`kind train` or `kind stage`), as the scenario's step table gives them. */
const KINDS_BY_STEP: Record<string, string[]> = {
  '12:32': ['delay SE1'],
  '12:54': ['incident_stage announced', 'stopped SE1'],
  '12:56': ['stopped SE4'],
  '13:06': ['incident_stage handling'],
  '13:21': ['stopped SE2'],
  '13:24': ['resume_estimate SE1', 'resume_estimate SE4', 'resume_estimate SE2'],
  '13:50': ['incident_stage reopened'],
  '13:52': ['resumed SE1'],
  '13:54': ['resumed SE4'],
  '13:56': ['resumed SE2'],
  '14:09': [], // the 63-min report, below the 10-min gate
  '14:24': ['incident_stage normal'],
};
const label = (n: any) => (n.trainCode ? `${n.kind} ${n.trainCode}` : `${n.kind} ${n.stage}`);

let db: Db;
beforeAll(async () => {
  db = await curatedDb();
}, 60_000);

describe('/ops access', () => {
  it('answers 404 when OPS_KEY is unset or empty', async () => {
    for (const opsKey of [undefined, '']) {
      const app = createApp(db, { opsKey, clock: new DemoClock() });
      const r = await call(app, 'GET', '/ops/scenario/status');
      expect(r.status).toBe(404);
    }
  });

  it('answers 401 UNAUTHORIZED for a wrong or missing key', async () => {
    const app = createApp(db, { opsKey: KEY, clock: new DemoClock() });
    for (const key of ['nope', null, '']) {
      const r = await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' }, key);
      expect(r).toEqual({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: expect.any(String) } } });
    }
    expect(await storedScenarioId(db)).toBeNull();
  });

  it('rejects an unknown scenario id', async () => {
    const app = createApp(db, { opsKey: KEY, clock: new DemoClock() });
    expect((await call(app, 'POST', '/ops/scenario/start', { id: 'nope' })).status).toBe(400);
  });
});

describe('a full rehearsal', () => {
  it('start → next until done → reset → start again', async () => {
    const bus = new LiveBus();
    const events: BusEvent[] = [];
    bus.subscribe((e) => events.push(e));
    const clock = new DemoClock();
    const app = createApp(db, { opsKey: KEY, clock, bus });

    expect((await call(app, 'POST', '/ops/scenario/next')).body.error.code).toBe('NO_SCENARIO');

    const start = await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' });
    expect(start.status).toBe(200);
    expect(start.body.epoch).toMatch(/^hai-van-[a-z0-9]{8}$/);
    expect(start.body.steps).toHaveLength(12);
    expect(start.body.steps.map((s: any) => hm(s.at))).toEqual(Object.keys(KINDS_BY_STEP));
    expect(clock.state?.speed).toBe(0);
    expect(clock.now().toISOString()).toBe(start.body.clockStart);
    expect((await getDemoClock(db))?.anchorDemo.toISOString()).toBe(start.body.clockStart);
    expect(events).toEqual([{ type: 'clock', clock: expect.objectContaining({ now: start.body.clockStart, demo: true, speed: 0, epoch: start.body.epoch }) }]);

    const firstIds: string[] = [];
    for (const [i, step] of start.body.steps.entries()) {
      events.length = 0;
      const r = await call(app, 'POST', '/ops/scenario/next');
      expect(r.status).toBe(200);
      expect(r.body.now).toBe(step.at);
      expect(r.body.step.titleVi).toBe(step.titleVi);
      expect(r.body.notices.map(label)).toEqual(KINDS_BY_STEP[hm(step.at)]);
      // Each notice on the bus, then the clock.
      expect(events).toEqual([
        ...r.body.notices.map((notice: any) => ({ type: 'notice', notice })),
        { type: 'clock', clock: expect.objectContaining({ now: step.at, speed: 0 }) },
      ]);
      firstIds.push(...r.body.notices.map((n: any) => n.id));
      // Frozen between steps.
      await new Promise((res) => setTimeout(res, 5));
      expect(clock.now().toISOString()).toBe(step.at);
      const status = await call(app, 'GET', '/ops/scenario/status');
      expect(status.body.past).toHaveLength(i + 1);
      expect(status.body.remaining).toHaveLength(11 - i);
    }
    expect(hm(start.body.steps[10].at)).toBe('14:09');

    const done = await call(app, 'POST', '/ops/scenario/next');
    expect(done).toEqual({ status: 409, body: { error: { code: 'SCENARIO_DONE', message: expect.any(String) } } });

    events.length = 0;
    expect((await call(app, 'POST', '/ops/scenario/reset')).status).toBe(200);
    expect(await storedScenarioId(db)).toBeNull();
    expect(await visibleIncidents(db, FAR)).toEqual([]);
    expect(await visibleRunEvents(db, FAR)).toEqual([]);
    expect(clock.demo).toBe(false);
    expect(await getDemoClock(db)).toBeNull();
    expect(events).toEqual([{ type: 'clock', clock: expect.objectContaining({ demo: false, epoch: '' }) }]);
    expect((await call(app, 'POST', '/ops/scenario/next')).body.error.code).toBe('NO_SCENARIO');

    const again = await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' });
    expect(again.body.epoch).not.toBe(start.body.epoch);
    const r = await call(app, 'POST', '/ops/scenario/next');
    expect(r.body.notices).toHaveLength(1);
    expect(firstIds).not.toContain(r.body.notices[0].id);
  }, 60_000);

  it('start twice leaves one scenario, no duplicate rows', async () => {
    const app = createApp(db, { opsKey: KEY, clock: new DemoClock() });
    await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' });
    const n = (await visibleRunEvents(db, FAR)).length;
    const second = await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' });
    const rows = await visibleRunEvents(db, FAR);
    expect(rows).toHaveLength(n);
    expect(rows.every((e) => e.id.startsWith(second.body.epoch))).toBe(true);
    expect(await visibleIncidents(db, FAR)).toHaveLength(1);
  }, 60_000);
});

describe('with real news stored', () => {
  it('counts and steps through scenario rows only, and a reset keeps the news', async () => {
    const own = await curatedDb();
    await insertNews(own);
    const app = createApp(own, { opsKey: KEY, clock: new DemoClock() });
    const idle = await call(app, 'GET', '/ops/scenario/status');
    expect(idle.body).toMatchObject({ epoch: '', past: [], remaining: [] });
    expect((await call(app, 'POST', '/ops/scenario/next')).body.error.code).toBe('NO_SCENARIO');

    const start = await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' });
    const status = await call(app, 'GET', '/ops/scenario/status');
    expect([...status.body.past, ...status.body.remaining].map((s: any) => s.at)).toEqual(start.body.steps.map((s: any) => s.at));
    for (const step of start.body.steps) {
      const r = await call(app, 'POST', '/ops/scenario/next');
      expect(r.body.step).toEqual(step);
      expect(r.body.notices.map(label)).toEqual(KINDS_BY_STEP[hm(step.at)]);
    }
    expect((await call(app, 'POST', '/ops/scenario/next')).body.error.code).toBe('SCENARIO_DONE');

    await call(app, 'POST', '/ops/scenario/reset');
    expect((await visibleIncidents(own, FAR)).map((i) => [i.id, i.updates.length])).toEqual([['news-1', 2]]);
    expect((await visibleRunEvents(own, FAR)).map((e) => e.id)).toEqual(['news-d']);
  }, 60_000);
});

describe('morning news on the real timetable', () => {
  it('concerns the evening trains, in the notices and on each run', async () => {
    const own = await curatedDb();
    const at = vn('2026-12-11 07:00');
    const text = { titleVi: '', titleEn: '', placeVi: '', placeEn: '' };
    await own.insert(incidents).values({ ...text, id: 'n', kind: 'landslide', kmM: 765_000, announcedAt: at, origin: 'news', expiresAt: vn('2026-12-12 10:00') });
    await own.insert(incidentUpdates).values([
      { id: 'u1', incidentId: 'n', at, stage: 'handling', messageVi: '', messageEn: '' },
      { id: 'u2', incidentId: 'n', at: vn('2026-12-11 10:00'), stage: 'reopened', messageVi: '', messageEn: '' },
    ]);
    let now = at;
    const app = createApp(own, { now: () => now });
    const live = (path: string) => call(app, 'GET', path);
    const keys = (runs: any[]) => runs.map((r) => `${r.trainCode}@${r.serviceDate}`);
    const evening = ['SE1', 'SE2', 'SE3', 'SE4'].map((c) => `${c}@2026-12-11`);

    const affected = keys((await live('/incidents/n')).body.affected);
    expect(affected).toEqual(expect.arrayContaining(evening));
    expect(affected).not.toContain('SE9@2026-12-12'); // leaves 30 h later
    for (const code of ['SE1', 'SE2', 'SE3', 'SE4']) {
      expect((await live(`/trains/${code}/live?date=2026-12-11`)).body.routeIncidentIds, code).toEqual(['n']);
    }
    expect((await live('/trains/SE9/live?date=2026-12-12')).body.routeIncidentIds).toEqual([]);

    now = vn('2026-12-11 10:00');
    const { body } = await live('/notices?since=2026-12-10T23:00:00Z');
    expect(body.map((n: any) => n.stage)).toEqual(['handling', 'reopened']);
    for (const n of body) expect(keys(n.affected)).toEqual(expect.arrayContaining(evening));
    expect(keys(body[0].affected)).toEqual(affected);
  }, 60_000);
});

describe('a database without the main line', () => {
  it('fails the start and stores nothing', async () => {
    const bare = await createDb('pglite:memory');
    await migrate(bare);
    await bare.delete(lineStations);
    await bare.delete(railLines);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp(bare, { opsKey: KEY, clock: new DemoClock() });
    expect((await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' })).status).toBe(500);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: 'No rail line BN in the database' }));
    log.mockRestore();
    expect(await storedScenarioId(bare)).toBeNull();
  }, 60_000);
});

describe('a start that fails', () => {
  it('leaves the running scenario and its clock', async () => {
    const own = await curatedDb();
    const clock = new DemoClock();
    const app = createApp(own, { opsKey: KEY, clock });
    const { epoch, clockStart } = (await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' })).body;
    const rows = (await visibleRunEvents(own, FAR)).length;

    await own.delete(trainStops);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' })).status).toBe(500);
    log.mockRestore();

    expect(await storedScenarioId(own)).toBe(epoch);
    expect(await visibleRunEvents(own, FAR)).toHaveLength(rows);
    expect(clock.now().toISOString()).toBe(clockStart);
  }, 60_000);
});

describe('a train with a stop off its line', () => {
  it('is left out and reported once; /live, /notices and the scenario still answer', async () => {
    const own = await curatedDb();
    await own.insert(stations).values({ code: 'ZZZ', nameVi: 'Lạc', nameEn: 'Lost', nameSearch: 'lac', province: 'Lạc', lat: 16, lng: 108, facilities: [] });
    await own.insert(trains).values({ code: 'BAD1', nameVi: 'BAD1', nameEn: 'BAD1', type: 'BAD', source: 'network' });
    await own.insert(trainStops).values([
      { trainCode: 'BAD1', seq: 1, stationCode: 'HUE', dayOffset: 0, arrMin: null, depMin: 0, km: 0 },
      { trainCode: 'BAD1', seq: 2, stationCode: 'ZZZ', dayOffset: 0, arrMin: 1439, depMin: null, km: 100 },
    ]);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp(own, { opsKey: KEY, clock: new DemoClock() });

    expect((await call(app, 'POST', '/ops/scenario/start', { id: 'hai-van' })).status).toBe(200);
    const next = await call(app, 'POST', '/ops/scenario/next');
    expect(next.body.notices.map(label)).toEqual(['delay SE1']);
    const live = await call(app, 'GET', '/live');
    expect(live.status).toBe(200);
    const codes = live.body.runs.map((r: any) => r.trainCode);
    expect(codes).toContain('SE1');
    expect(codes).not.toContain('BAD1');
    const since = new Date(Date.parse(next.body.now) - 60_000).toISOString();
    expect((await call(app, 'GET', `/notices?since=${since}`)).status).toBe(200);

    expect(log.mock.calls).toEqual([[expect.stringMatching(/BAD1.*ZZZ/)]]);
    log.mockRestore();
  }, 60_000);
});

describe('next after a restart', () => {
  it('continues from the saved clock on a new app over the same db', async () => {
    const first = createApp(db, { opsKey: KEY, clock: new DemoClock() });
    const start = await call(first, 'POST', '/ops/scenario/start', { id: 'hai-van' });
    await call(first, 'POST', '/ops/scenario/next');
    await call(first, 'POST', '/ops/scenario/next');

    const app = createApp(db, { opsKey: KEY, clock: await loadClock(db) });
    const r = await call(app, 'POST', '/ops/scenario/next');
    expect(r.status).toBe(200);
    expect(r.body.now).toBe(start.body.steps[2].at);
    expect(r.body.step.titleEn).toBe(start.body.steps[2].titleEn);
    expect(r.body.notices.map(label)).toEqual(['stopped SE4']);
    const status = await call(app, 'GET', '/ops/scenario/status');
    expect(status.body.epoch).toBe(start.body.epoch);
    expect(status.body.remaining).toHaveLength(9);
  }, 60_000);
});
