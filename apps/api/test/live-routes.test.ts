import { incidents, insertIncident, insertIncidentUpdates, insertRunEvents, newsItems, type Db } from '@vr/db';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { DemoClock } from '../src/clock';
import { LiveBus } from '../src/live/bus';
import { DATE, insertNews, insertScript, liveDb, SCENARIO, vn } from './live-fixtures';

let t = vn('2026-12-11 09:40');
const now = () => t;

let db: Db;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  db = await liveDb();
  await insertScript(db);
  app = createApp(db, { now });
}, 30_000);

const get = async (path: string, on = app) => {
  const res = await on.request(path);
  return { status: res.status, body: (await res.json()) as any };
};
const at = async <T>(local: string, fn: () => Promise<T>): Promise<T> => {
  const before = t;
  t = vn(local);
  try {
    return await fn();
  } finally {
    t = before;
  }
};

describe('GET /clock', () => {
  it('gives now, real-time defaults and the stored scenario as epoch', async () => {
    expect(await get('/clock')).toEqual({
      status: 200,
      body: { now: t.toISOString(), demo: false, speed: 1, epoch: SCENARIO },
    });
  });

  it('reads demo and speed from the clock, and now from it when no now is given', async () => {
    const clock = new DemoClock();
    clock.set(vn('2026-12-11 09:40'), 0);
    const { body } = await get('/clock', createApp(db, { clock }));
    expect(body).toEqual({ now: vn('2026-12-11 09:40').toISOString(), demo: true, speed: 0, epoch: SCENARIO });
    expect((await get('/live', createApp(db, { clock }))).body.now).toBe(body.now);
  });

  it('has an empty epoch without scenario rows', async () => {
    expect((await get('/clock', createApp(await liveDb(), { now }))).body.epoch).toBe('');
  });
});

describe('GET /live', () => {
  it('lists every run on the line with position, and the active incidents', async () => {
    const { status, body } = await get('/live');
    expect(status).toBe(200);
    expect(body.now).toBe(t.toISOString());
    expect(body.runs.map((r: any) => `${r.trainCode}@${r.serviceDate}:${r.status}`)).toEqual([
      'SE3@2026-12-10:stopped',
      'SE4@2026-12-10:on_time',
      'SE9@2026-12-10:on_time',
    ]);
    const se3 = body.runs[0];
    expect(se3).toMatchObject({
      originCode: 'HNO',
      terminusCode: 'SGO',
      // Scheduled, also for a late train.
      departAt: '2026-12-10T12:00:00.000Z',
      phase: 'stopped',
      delayMin: 50,
      direction: 'south',
      prev: { code: 'HUE', km: 688 },
      next: { code: 'DNA', km: 791 },
      incidentIds: ['inc-1'],
      nextStop: { stationCode: 'DNA', expectedAt: '2026-12-11T05:00:00.000Z', passed: false },
    });
    expect(se3.kmLabel).toMatch(/^Km 7\d\d\+\d{3}$/);
    expect(se3.lat).toBeGreaterThan(16.07);
    expect(se3.lat).toBeLessThan(16.46);
    expect(body.incidents.map((i: any) => i.id)).toEqual(['inc-1']);
  });

  it('drops an incident once it is back to normal', async () => {
    expect((await at('2026-12-11 10:20', () => get('/live'))).body.incidents).toHaveLength(1);
  });
});

describe('GET /trains/:code/runs', () => {
  it('lists runs on the line plus the next departure, with scheduled ends', async () => {
    const { status, body } = await get('/trains/se%203/runs');
    expect(status).toBe(200);
    expect(body).toEqual({
      trainCode: 'SE3',
      runs: [
        {
          serviceDate: DATE,
          phase: 'stopped',
          status: 'stopped',
          basis: 'reported',
          delayMin: 50,
          departAt: '2026-12-10T12:00:00.000Z',
          arriveAt: '2026-12-11T22:00:00.000Z',
        },
        {
          serviceDate: '2026-12-11',
          phase: 'not_started',
          status: 'not_started',
          basis: 'timetable',
          delayMin: 0,
          departAt: '2026-12-11T12:00:00.000Z',
          arriveAt: '2026-12-12T22:00:00.000Z',
        },
      ],
    });
  });

  it('404s on an unknown train', async () => {
    const { status, body } = await get('/trains/XX1/runs');
    expect(status).toBe(404);
    expect(body.error.code).toBe('TRAIN_NOT_FOUND');
  });
});

describe('GET /trains/:code/live', () => {
  it('defaults to the run on the line, with stops, stop and incident', async () => {
    const { status, body } = await get('/trains/SE3/live');
    expect(status).toBe(200);
    expect(body).toMatchObject({
      trainCode: 'SE3',
      serviceDate: DATE,
      status: 'stopped',
      stoppedSince: '2026-12-11T02:00:00.000Z',
      expectedResumeAt: '2026-12-11T03:50:00.000Z',
      lastReportAt: '2026-12-11T02:00:00.000Z',
      otherLiveDates: [],
    });
    expect(body.stops.map((s: any) => [s.stationCode, s.passed])).toEqual([
      ['HNO', true],
      ['VIN', true],
      ['HUE', true],
      ['DNA', false],
      ['NTR', false],
      ['SGO', false],
    ]);
    expect(body.incidents.map((i: any) => [i.id, i.stage])).toEqual([['inc-1', 'handling']]);
  });

  it('of two runs on the line picks the one that departed most recently, listing the other', async () => {
    const { body } = await at('2026-12-11 14:30', () => get('/trains/SE9/live'));
    expect(body.serviceDate).toBe('2026-12-11');
    expect(body.otherLiveDates).toEqual(['2026-12-10']);
    const older = await at('2026-12-11 14:30', () => get('/trains/SE9/live?date=2026-12-10'));
    expect(older.body).toMatchObject({ serviceDate: '2026-12-10', otherLiveDates: ['2026-12-11'] });
  });

  it('else the next departure, else the run that arrived last', async () => {
    // SE7 runs Mondays: 14 Dec leaves at 19:00; the run of 7 Dec arrived 9 Dec 05:00.
    expect((await at('2026-12-14 08:00', () => get('/trains/SE7/live'))).body).toMatchObject({
      serviceDate: '2026-12-14',
      phase: 'not_started',
    });
    expect((await at('2026-12-09 10:00', () => get('/trains/SE7/live'))).body).toMatchObject({
      serviceDate: '2026-12-07',
      phase: 'arrived',
    });
    const none = await get('/trains/SE7/live');
    expect(none.status).toBe(404);
    expect(none.body.error.code).toBe('RUN_NOT_FOUND');
  });

  it('answers an explicit date in range, even a run not near now', async () => {
    const { status, body } = await get('/trains/SE3/live?date=2026-12-12');
    expect(status).toBe(200);
    expect(body).toMatchObject({ serviceDate: '2026-12-12', phase: 'not_started', otherLiveDates: [DATE] });
  });

  it('404s a date the train does not run or out of range, 400s a malformed date, 404s an unknown train', async () => {
    for (const path of ['/trains/SE7/live?date=2026-12-11', '/trains/SE3/live?date=2026-12-13', '/trains/SE3/live?date=2026-12-06']) {
      const r = await get(path);
      expect([r.status, r.body.error.code], path).toEqual([404, 'RUN_NOT_FOUND']);
    }
    for (const date of ['2026-02-30', 'today', '']) {
      const r = await get(`/trains/SE3/live?date=${date}`);
      expect([r.status, r.body.error.code], date).toEqual([400, 'INVALID_QUERY']);
    }
    expect((await get('/trains/NOPE/live')).body.error.code).toBe('TRAIN_NOT_FOUND');
  });
});

describe('GET /incidents', () => {
  it('lists visible incidents with stage, current estimate, place and affected runs', async () => {
    const { status, body } = await get('/incidents');
    expect(status).toBe(200);
    expect(body).toEqual([
      expect.objectContaining({
        id: 'inc-1',
        kind: 'fallen_tree',
        stage: 'handling',
        active: true,
        km: 765.2,
        kmLabel: 'Km 765+200',
        kmEnd: null,
        prevStationCode: 'HUE',
        nextStationCode: 'DNA',
        announcedAt: '2026-12-11T02:00:00.000Z',
        updatedAt: '2026-12-11T02:30:00.000Z',
        expectedClearAt: '2026-12-11T03:50:00.000Z',
        affected: [{ trainCode: 'SE3', serviceDate: DATE }],
      }),
    ]);
  });

  it('filters active ones, and has no estimate once reopened', async () => {
    await at('2026-12-11 10:20', async () => {
      expect((await get('/incidents?active=1')).body.map((i: any) => [i.stage, i.expectedClearAt])).toEqual([['reopened', null]]);
    });
    await at('2026-12-11 08:30', async () => {
      expect((await get('/incidents')).body).toEqual([]);
    });
    expect((await get('/incidents?active=yes')).status).toBe(400);
  });
});

describe('GET /incidents/:id', () => {
  it('gives visible updates oldest first and the live state of affected runs', async () => {
    const { status, body } = await get('/incidents/inc-1');
    expect(status).toBe(200);
    expect(body.updates.map((u: any) => [u.stage, u.expectedClearAt])).toEqual([
      ['announced', null],
      ['handling', '2026-12-11T03:30:00.000Z'],
      ['handling', '2026-12-11T03:50:00.000Z'],
    ]);
    expect(body.affectedRuns).toEqual([
      expect.objectContaining({
        trainCode: 'SE3',
        serviceDate: DATE,
        status: 'stopped',
        nextStop: expect.objectContaining({ stationCode: 'DNA', expectedAt: '2026-12-11T05:00:00.000Z' }),
      }),
    ]);
  });

  it('404s unknown and not yet announced incidents', async () => {
    for (const r of [await get('/incidents/nope'), await at('2026-12-11 08:59', () => get('/incidents/inc-1'))]) {
      expect([r.status, r.body.error.code]).toEqual([404, 'INCIDENT_NOT_FOUND']);
    }
  });
});

describe('GET /notices', () => {
  const ids = async (local: string, since: string) =>
    (await at(local, () => get(`/notices?since=${encodeURIComponent(since)}`))).body.map((n: any) => n.id);

  it('builds the scripted feed into its notices, in order', async () => {
    const { body } = await at('2026-12-11 10:30', () => get('/notices?since=2026-12-11T00:00:00Z'));
    expect(body.map((n: any) => [n.id, n.kind])).toEqual([
      ['e1:delay:SE3@2026-12-10', 'delay'],
      ['u1:incident_stage', 'incident_stage'],
      ['e2:stopped:SE3@2026-12-10', 'stopped'],
      ['u2:incident_stage', 'incident_stage'],
      ['u3:resume_estimate:SE3@2026-12-10', 'resume_estimate'],
      ['u4:incident_stage', 'incident_stage'],
      ['e3:resumed:SE3@2026-12-10', 'resumed'],
    ]);
  });

  it('keeps since < at <= now, and looks back at most 24 h', async () => {
    expect(await ids('2026-12-11 10:05', '2026-12-11T09:10:00+07:00')).toEqual([
      'u3:resume_estimate:SE3@2026-12-10',
      'u4:incident_stage',
    ]);
    expect(await ids('2026-12-12 09:20', '2026-12-01T00:00:00Z')).toEqual([
      'u3:resume_estimate:SE3@2026-12-10',
      'u4:incident_stage',
      'e3:resumed:SE3@2026-12-10',
    ]);
  });

  it('400s a missing or malformed since', async () => {
    for (const q of ['', '?since=', '?since=yesterday', '?since=2026-12-11']) {
      const r = await get(`/notices${q}`);
      expect([r.status, r.body.error.code], q).toEqual([400, 'INVALID_QUERY']);
    }
  });
});

describe('GET /network', () => {
  it('falls back to station points for the track', async () => {
    const { body } = await get('/network');
    expect(body.line.map((s: any) => [s.code, s.km])).toEqual([
      ['HNO', 0],
      ['VIN', 319],
      ['HUE', 688],
      ['DNA', 791],
      ['NTR', 1315],
      ['SGO', 1726],
    ]);
    expect(body.track).toHaveLength(6);
    expect(body.track[0]).toEqual([105.84083, 21.02417]);
  });

  it('returns the imported track as [lng, lat] and places runs on it', async () => {
    const track = [
      { lat: 21, lng: 105, km: 0 },
      { lat: 16, lng: 108, km: 800 },
      { lat: 10, lng: 106, km: 1726 },
    ];
    const own = createApp(await liveDb(track), { now });
    expect((await get('/network', own)).body.track).toEqual([
      [105, 21],
      [108, 16],
      [106, 10],
    ]);
    const se4 = (await get('/live', own)).body.runs.find((r: any) => r.trainCode === 'SE4');
    expect(se4.lng).toBeLessThanOrEqual(108);
    expect(se4.lng).toBeGreaterThan(107.5);
  });
});

describe('GET /search', () => {
  it('defaults the date to the injected now', async () => {
    const { body } = await at('2026-12-01 10:00', () => get('/search?from=HNO&to=DNA'));
    expect(body.map((j: any) => j.serviceDate)).toEqual(['2026-12-01', '2026-12-01']);
  });
});

describe('leaks', () => {
  it('no response changes for rows dated after now', async () => {
    const own = await liveDb();
    await insertScript(own);
    const ownApp = createApp(own, { now });
    const paths = [
      '/clock',
      '/live',
      '/trains/SE3/runs',
      '/trains/SE4/runs',
      '/trains/SE3/live',
      '/trains/SE4/live',
      '/trains/SE3/live?date=2026-12-11',
      '/incidents',
      '/incidents?active=1',
      '/incidents/inc-1',
      '/incidents/inc-2',
      '/notices?since=2026-12-10T00:00:00Z',
    ];
    const read = () => Promise.all(paths.map(async (p) => [p, await get(p, ownApp)]));
    const before = await read();

    await insertIncident(own, {
      id: 'inc-2',
      kind: 'landslide',
      km: 900,
      titleVi: 'Sạt lở',
      titleEn: 'Landslide',
      placeVi: '',
      placeEn: '',
      announcedAt: vn('2026-12-11 09:45'),
      scenarioId: SCENARIO,
    });
    await insertIncidentUpdates(own, [
      { id: 'f1', incidentId: 'inc-2', at: vn('2026-12-11 09:45'), stage: 'announced', messageVi: '', messageEn: '' },
      { id: 'f2', incidentId: 'inc-1', at: vn('2026-12-11 09:41'), stage: 'normal', messageVi: '', messageEn: '', expectedClearAt: vn('2026-12-11 09:50') },
    ]);
    const future = { serviceDate: DATE, at: vn('2026-12-11 09:41'), scenarioId: SCENARIO };
    await insertRunEvents(own, [
      { ...future, id: 'f3', trainCode: 'SE4', kind: 'stop', incidentId: 'inc-1', expectedResumeAt: vn('2026-12-11 11:00') },
      { ...future, id: 'f4', trainCode: 'SE3', kind: 'resume' },
      { ...future, id: 'f5', trainCode: 'SE9', kind: 'stop', incidentId: 'inc-2' },
      { ...future, id: 'f6', trainCode: 'SE3', serviceDate: '2026-12-11', kind: 'delay', delayMin: 30 },
    ]);
    expect(await read()).toEqual(before);
  }, 30_000);
});

describe('news incidents', () => {
  let own: Db;
  let news: ReturnType<typeof createApp>;
  beforeAll(async () => {
    own = await liveDb();
    await insertScript(own);
    await insertNews(own);
    news = createApp(own, { now });
  }, 30_000);

  const NOTICES = '/notices?since=2026-12-11T00:00:00Z';
  /** 09:40: SE3 of the 10th is in the section, SE4 has not reached it, SE9 is beyond it. Every later run has it ahead. */
  const AHEAD = [
    { trainCode: 'SE3', serviceDate: DATE },
    { trainCode: 'SE3', serviceDate: '2026-12-11' },
    { trainCode: 'SE4', serviceDate: DATE },
    { trainCode: 'SE4', serviceDate: '2026-12-11' },
    { trainCode: 'SE9', serviceDate: '2026-12-11' },
  ];

  it('say what each run status rests on', async () => {
    const { body } = await get('/live', news);
    expect(body.runs.map((r: any) => [r.trainCode, r.basis, r.incidentIds, r.routeIncidentIds])).toEqual([
      ['SE3', 'reported', ['inc-1'], ['news-1']],
      ['SE4', 'timetable', [], ['news-1']],
      ['SE9', 'reported', [], []],
    ]);
    expect((await get('/trains/SE4/live', news)).body).toMatchObject({ basis: 'timetable', status: 'on_time', lastReportAt: null });
  });

  it('are listed with their section, the runs that have to pass and the article of each update', async () => {
    const { body } = await get('/incidents/news-1', news);
    expect(body).toMatchObject({
      origin: 'news',
      stage: 'handling',
      active: true,
      stale: false,
      km: 688,
      kmEnd: 791,
      prevStationCode: 'HUE',
      nextStationCode: 'DNA',
      affected: AHEAD,
    });
    expect(body.updates.map((u: any) => u.source)).toEqual([
      { name: 'Tuổi Trẻ', url: 'https://tuoitre.vn/a', publishedAt: '2026-12-11T01:50:00.000Z', dateOnly: false },
      { name: 'VnExpress', url: 'https://vnexpress.net/b', publishedAt: '2026-12-11T02:25:00.000Z', dateOnly: false },
    ]);
    expect(body.affectedRuns).toHaveLength(AHEAD.length);
    const scenario = (await get('/incidents/inc-1', news)).body;
    expect(scenario).toMatchObject({ origin: 'scenario', stale: false, affected: [AHEAD[0]] });
    expect(scenario.updates.map((u: any) => u.source)).toEqual([null, null, null]);
  });

  it('takes the next station from the end of the section', async () => {
    const long = await liveDb();
    await insertNews(long);
    await long.update(incidents).set({ kmM: 700_000, kmEndM: 900_000 });
    const { body } = await get('/incidents/news-1', createApp(long, { now }));
    expect([body.prevStationCode, body.nextStationCode]).toEqual(['HUE', 'NTR']);
  });

  it('are in the detail of a run once, next to the one that stopped it', async () => {
    const { body } = await get('/trains/SE3/live', news);
    expect(body.incidents.map((i: any) => i.id)).toEqual(['inc-1', 'news-1']);
    expect((await get('/trains/SE9/live?date=2026-12-10', news)).body.incidents).toEqual([]);
  });

  it('tell their runs in the notices', async () => {
    const stage = (await get(NOTICES, news)).body.filter((n: any) => n.incidentId === 'news-1');
    expect(stage.map((n: any) => [n.id, n.affected])).toEqual([['unews-a:incident_stage', AHEAD]]);
  });

  it('say when an article has a date but no time', async () => {
    const own = await liveDb();
    await insertNews(own);
    await own.update(newsItems).set({ dateOnly: true });
    const { body } = await get('/incidents/news-1', createApp(own, { now }));
    expect(body.updates.map((u: any) => u.source.dateOnly)).toEqual([true, true]);
  });

  it('concern runs only while announced or being handled, but tell those runs of the reopening', async () => {
    const later = await liveDb();
    await insertNews(later);
    await insertIncidentUpdates(later, [
      { id: 'open', incidentId: 'news-1', at: vn('2026-12-11 09:35'), stage: 'reopened', messageVi: '', messageEn: '' },
    ]);
    const app = createApp(later, { now });
    expect((await get('/trains/SE4/live', app)).body).toMatchObject({ routeIncidentIds: [], incidents: [] });
    expect((await get('/incidents?active=1', app)).body).toMatchObject([{ id: 'news-1', stage: 'reopened', active: true, affected: [] }]);
    expect((await get('/incidents/news-1', app)).body).toMatchObject({ affected: [], affectedRuns: [] });
    const reopening = (await get(NOTICES, app)).body.find((n: any) => n.stage === 'reopened');
    expect(reopening.affected).toEqual(AHEAD);
    const expired = await at('2026-12-12 09:30', () => get('/incidents/news-1', app));
    expect(expired.body).toMatchObject({ active: false, stale: false });
  });

  it('expire: readable but not current, with the same stage and no new notice', async () => {
    const before = await at('2026-12-12 09:29', () => get('/incidents/news-1', news));
    expect(before.body).toMatchObject({ active: true, stale: false });
    await at('2026-12-12 09:30', async () => {
      expect((await get('/incidents/news-1', news)).body).toMatchObject({ stage: 'handling', active: false, stale: true, affected: [] });
      expect((await get('/incidents', news)).body.map((i: any) => i.id)).toEqual(['news-1', 'inc-1']);
      expect((await get('/incidents?active=1', news)).body.map((i: any) => i.id)).toEqual(['inc-1']);
      const { body } = await get('/live', news);
      expect(body.incidents.map((i: any) => i.id)).toEqual(['inc-1']);
      expect(body.runs.flatMap((r: any) => r.routeIncidentIds)).toEqual([]);
      expect((await get('/notices?since=2026-12-12T02:00:00Z', news)).body).toEqual([]);
    });
  });

  it('leave the lists 24 h after they expired, but stay readable by id until retracted', async () => {
    const old = await liveDb();
    await insertNews(old);
    const app = createApp(old, { now });
    await at('2026-12-13 09:30', async () => expect((await get('/incidents', app)).body).toHaveLength(1));
    await at('2026-12-13 09:31', async () => {
      expect((await get('/incidents', app)).body).toEqual([]);
      const { status, body } = await get('/incidents/news-1', app);
      expect(status).toBe(200);
      expect(body).toMatchObject({ stage: 'handling', active: false, stale: true, affected: [] });
      expect(body.updates).toHaveLength(2);
      const clock = new DemoClock();
      clock.set(t, 0);
      expect((await get('/incidents/news-1', createApp(old, { clock }))).status).toBe(404);
      await old.update(incidents).set({ retractedAt: t });
      expect((await get('/incidents/news-1', app)).status).toBe(404);
    });
  });

  it('give the same notice whatever is reported after it', async () => {
    const own = await liveDb();
    await insertNews(own);
    const app = createApp(own, { now });
    const first = (await at('2026-12-11 09:25', () => get(NOTICES, app))).body;
    expect(first.map((n: any) => n.kind)).toEqual(['incident_stage', 'delay']);

    // SE4 becomes 5 h late, the line reopens and the incident lives longer.
    await insertRunEvents(own, [{ id: 'late', trainCode: 'SE4', serviceDate: DATE, at: vn('2026-12-11 10:00'), kind: 'delay', delayMin: 300 }]);
    await insertIncidentUpdates(own, [
      { id: 'open', incidentId: 'news-1', at: vn('2026-12-11 20:00'), stage: 'reopened', messageVi: '', messageEn: '' },
    ]);
    await own.update(incidents).set({ expiresAt: vn('2026-12-12 20:00') });
    const second = (await at('2026-12-11 21:00', () => get(NOTICES, app))).body;
    expect(second.map((n: any) => n.kind)).toEqual(['incident_stage', 'delay', 'delay', 'incident_stage']);
    expect(second.slice(0, 2)).toEqual(first);
  });

  it('do not exist while the clock is a demo clock', async () => {
    const clock = new DemoClock();
    clock.set(t, 0);
    const demo = createApp(own, { clock });
    const scenario = await liveDb();
    await insertScript(scenario);
    const clean = createApp(scenario, { clock });
    for (const path of ['/live', '/trains/SE3/live', '/trains/SE9/live', '/trains/SE9/runs', '/incidents', '/incidents/inc-1', NOTICES]) {
      expect(await get(path, demo), path).toEqual(await get(path, clean));
    }
    expect((await get('/incidents/news-1', demo)).status).toBe(404);
    clock.clear();
    clock.set(t, 1);
    expect((await get('/live', demo)).body.incidents.map((i: any) => i.id)).toEqual(['inc-1']);
  });
});

// ------------------------------------------------------------------ SSE

/** Reads SSE frames from a response body until `count` frames arrived. */
function frames(res: Response) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return {
    reader,
    async next(): Promise<{ event: string; id?: string; data: any }> {
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end >= 0) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const field = (name: string) =>
            frame
              .split('\n')
              .find((l) => l.startsWith(`${name}: `))
              ?.slice(name.length + 2);
          const id = field('id');
          return { event: field('event')!, ...(id ? { id } : {}), data: JSON.parse(field('data')!) };
        }
        const { done, value } = await reader.read();
        if (done) throw new Error('stream ended');
        buffer += decoder.decode(value, { stream: true });
      }
    },
  };
}

describe('GET /live/stream', () => {
  it('sends clock first, forwards notices and clock changes, beats, and unsubscribes on cancel', async () => {
    const bus = new LiveBus();
    const live = createApp(db, { now, bus, heartbeatMs: 30 });
    const res = await live.request('/live/stream');
    expect(res.headers.get('content-type')).toMatch(/^text\/event-stream/);
    const s = frames(res);

    expect(await s.next()).toEqual({ event: 'clock', data: { now: t.toISOString(), demo: false, speed: 1, epoch: SCENARIO } });
    expect(bus.subscriberCount).toBe(1);

    const notice = (await get('/notices?since=2026-12-11T00:00:00Z')).body[0];
    bus.publish({ type: 'notice', notice });
    const clock = { now: '2026-12-11T03:00:00.000Z', demo: true, speed: 0, epoch: 'x' };
    bus.publish({ type: 'clock', clock });
    expect(await s.next()).toEqual({ event: 'notice', id: notice.id, data: notice });
    expect(await s.next()).toEqual({ event: 'clock', data: clock });
    expect(await s.next()).toEqual({ event: 'heartbeat', data: { now: t.toISOString(), speed: 1, epoch: SCENARIO } });

    await s.reader.cancel();
    await vi.waitFor(() => expect(bus.subscriberCount).toBe(0));
  });

  it('ends every stream when the bus closes, and refuses new ones', async () => {
    const bus = new LiveBus();
    const live = createApp(db, { now, bus, heartbeatMs: 60_000 });
    const s = frames(await live.request('/live/stream'));
    expect((await s.next()).event).toBe('clock');
    bus.close();
    await expect(s.next()).rejects.toThrow('stream ended');
    expect(bus.subscriberCount).toBe(0);
    expect((await live.request('/live/stream')).status).toBe(503);
  });
});
