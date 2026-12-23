// The Hải Vân scenario on every North–South train of the curated timetable (data/curated), in memory only.
import { fileURLToPath } from 'node:url';
import {
  addDays,
  buildNotices,
  compareFeedItems,
  candidateServiceDates,
  formatVnLocal,
  MAIN_LINE_ID,
  runState,
  searchJourneys,
  timeAtKm,
  vnToday,
  type FeedItem,
  type Incident,
  type NoticeContext,
  type NoticeDto,
  type RunEvent,
  type RunState,
  type Train,
} from '@vr/core';
import { readCurated, type RunEventInput } from '@vr/db';
import { describe, expect, it } from 'vitest';
import { buildScenario, isScenarioId, SCENARIO_IDS } from '../src/live/scenarios';
import { buildHaiVan, SITE_KM, type Scenario } from '../src/live/scenarios/hai-van';

const curated = readCurated(fileURLToPath(new URL('../../../data/curated/', import.meta.url)));
if (!curated.ok) throw new Error(curated.errors.join('\n'));
const { stations, network, trains: northSouth } = curated.data;
const trains = [...northSouth, ...network.trains].filter((t) => t.lineId === MAIN_LINE_ID);
const line = network.lines
  .find((l) => l.id === MAIN_LINE_ID)!
  .stations.map(({ code, km }) => ({ ...stations.find((x) => x.code === code)!, km }));

/** SE1 leaves Hà Nội on 11 Dec; the scenario plays out on 12 Dec. */
const DATE = '2026-12-11';
const input = (serviceDate = DATE, nonce = 'n1', of: Train[] = trains) => ({ trains: of, line, serviceDate, nonce });
const s = buildHaiVan(input());
const incident = s.incidents[0]!;
const MIN = 60_000;
const T0 = incident.announcedAt.getTime();
const at = (min: number) => new Date(T0 + min * MIN);
const vn = (d: Date | null | undefined) => (d ? formatVnLocal(d) : null);
const hm = (d: Date | null | undefined) => vn(d)?.slice(11) ?? null;

// ------------------------------------------------------------ rows → engine

function toEvent(r: RunEventInput): RunEvent {
  if (r.kind === 'delay') return { kind: 'delay', at: r.at, delayMin: r.delayMin ?? 0 };
  if (r.kind === 'stop') return { kind: 'stop', at: r.at, incidentId: r.incidentId ?? null, expectedResumeAt: r.expectedResumeAt ?? null };
  return { kind: 'resume', at: r.at };
}

/** The incident as visible at `now` (updates up to it). */
function incidentAt(sc: Scenario, now: number): Incident {
  const inc = sc.incidents[0]!;
  return {
    id: inc.id,
    kind: inc.kind,
    km: inc.km,
    kmEnd: inc.kmEnd ?? null,
    titleVi: inc.titleVi,
    titleEn: inc.titleEn,
    placeVi: inc.placeVi,
    placeEn: inc.placeEn,
    announcedAt: inc.announcedAt,
    updates: sc.updates
      .filter((u) => u.at.getTime() <= now)
      .map((u) => ({ at: u.at, stage: u.stage, messageVi: u.messageVi, messageEn: u.messageEn, expectedClearAt: u.expectedClearAt ?? null })),
  };
}

const trainOf = (code: string) => trains.find((t) => t.code === code)!;
const runDate = (sc: Scenario, code: string) => sc.events.find((e) => e.trainCode === code)!.serviceDate;

function stateAt(code: string, now: Date, sc: Scenario = s): RunState {
  const serviceDate = runDate(sc, code);
  const events = sc.events.filter((e) => e.trainCode === code && e.serviceDate === serviceDate).map(toEvent);
  const incidents = new Map([[sc.incidents[0]!.id, incidentAt(sc, now.getTime())]]);
  return runState({ train: trainOf(code), serviceDate, line, events, incidents }, now);
}
const expectedAt = (st: RunState, code: string) => st.stops.find((x) => x.stationCode === code)?.expectedAt;

// ------------------------------------------------------------ rows → notices

function feedOf(sc: Scenario): FeedItem[] {
  const items: FeedItem[] = [
    ...sc.updates.map((u): FeedItem => {
      const inc = incidentAt(sc, u.at.getTime());
      return { id: `u${u.id}`, at: u.at, kind: 'incident', incident: inc, update: inc.updates.find((x) => x.at.getTime() === u.at.getTime())! };
    }),
    ...sc.events.map((e): FeedItem => ({ id: `e${e.id}`, at: e.at, kind: 'run', trainCode: e.trainCode, serviceDate: e.serviceDate, event: toEvent(e) })),
  ];
  return items.sort(compareFeedItems);
}

/** The context the API gives for `feed[index]` (swap for core's `noticesFromFeed` when it lands). */
function contextFor(feed: FeedItem[], index: number): NoticeContext {
  const history = feed.slice(0, index + 1);
  const item = history[index]!;
  const incidents = new Map<string, Incident>();
  const reports = history.filter((h): h is Extract<FeedItem, { kind: 'run' }> => h.kind === 'run');
  for (const h of history) if (h.kind === 'incident') incidents.set(h.incident.id, h.incident);
  return {
    history,
    runAfter(trainCode, serviceDate) {
      const train = trains.find((t) => t.code === trainCode);
      if (!train) return null;
      const events = reports.filter((h) => h.trainCode === trainCode && h.serviceDate === serviceDate).map((h) => h.event);
      return runState({ train, serviceDate, line, events, incidents }, item.at);
    },
    affectedBy(incidentId) {
      const runs = new Map<string, { trainCode: string; serviceDate: string }>();
      for (const h of reports) {
        if (h.event.kind === 'stop' && h.event.incidentId === incidentId) {
          runs.set(`${h.trainCode}@${h.serviceDate}`, { trainCode: h.trainCode, serviceDate: h.serviceDate });
        }
      }
      return [...runs.values()];
    },
    stationName(code, lang) {
      const st = stations.find((x) => x.code === code);
      return st ? (lang === 'vi' ? st.nameVi : st.nameEn) : code;
    },
  };
}

/** Notices per step: those of the items visible in (previous step, step]. */
function noticesByStep(sc: Scenario): NoticeDto[][] {
  const feed = feedOf(sc);
  let prev = sc.clockStart.getTime();
  return sc.steps.map((step) => {
    const now = step.at.getTime();
    const out = feed.flatMap((item, i) => (item.at.getTime() > prev && item.at.getTime() <= now ? buildNotices(item, contextFor(feed, i)) : []));
    prev = now;
    return out;
  });
}
const forSE1 = (list: NoticeDto[]) => list.filter((n) => n.affected.some((a) => a.trainCode === 'SE1' && a.serviceDate === DATE));

// ------------------------------------------------------------ tests

describe('buildHaiVan: rows and steps', () => {
  it('targets SE1, SE4, SE2, SE17 and SE24 of the service date, with the epoch as scenario id', () => {
    expect(s.id).toBe('hai-van');
    expect(s.epoch).toBe('hai-van-n1');
    expect(new Set(s.events.map((e) => `${e.trainCode}@${e.serviceDate}`))).toEqual(
      new Set(['SE1@2026-12-11', 'SE4@2026-12-11', 'SE2@2026-12-11', 'SE17@2026-12-11', 'SE24@2026-12-11']),
    );
    expect(incident).toMatchObject({ kind: 'fallen_tree', km: SITE_KM, kmEnd: null, placeVi: 'đèo Hải Vân', placeEn: 'Hải Vân pass', scenarioId: s.epoch });
    for (const e of s.events) expect(e.scenarioId).toBe(s.epoch);
    for (const u of s.updates) expect(u.incidentId).toBe(incident.id);
    const ids = [incident.id, ...s.updates.map((u) => u.id), ...s.events.map((e) => e.id)];
    for (const id of ids) expect(id).toContain('n1');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('T0 is when SE1, reported late, reaches the site (floored to the minute)', () => {
    const rain = toEvent(s.events[0]!);
    expect(rain).toMatchObject({ kind: 'delay', delayMin: 10 });
    const reach = timeAtKm({ train: trainOf('SE1'), serviceDate: DATE, line, events: [rain] }, SITE_KM)!;
    expect(reach.getTime() - T0).toBeGreaterThanOrEqual(0);
    expect(reach.getTime() - T0).toBeLessThan(MIN);
    expect((T0 - rain.at.getTime()) / MIN).toBe(22);
  });

  it('steps are the distinct row instants in order, VN times on the day after the service date', () => {
    const instants = [...new Set([incident.announcedAt, ...s.updates.map((u) => u.at), ...s.events.map((e) => e.at)].map((d) => d.getTime()))].sort(
      (a, b) => a - b,
    );
    expect(s.steps.map((x) => x.at.getTime())).toEqual(instants);
    expect(s.steps.map((x) => hm(x.at))).toEqual([
      '12:32', '12:54', '12:56', '13:06', '13:21', '13:24', '13:38', '13:50', '13:52', '13:54', '13:56', '13:59', '14:02', '14:09', '14:24',
    ]);
    expect(s.steps.map((x) => (x.at.getTime() - T0) / MIN)).toEqual([-22, 0, 2, 12, 27, 30, 44, 56, 58, 60, 62, 65, 68, 75, 90]);
    for (const x of s.steps) expect(x.titleVi && x.titleEn).toBeTruthy();
    expect(vn(s.clockStart)).toBe('2026-12-12 12:29');
    expect(s.updates.map((u) => [u.stage, hm(u.at), hm(u.expectedClearAt)])).toEqual([
      ['announced', '12:54', null],
      ['handling', '13:06', '13:39'],
      ['handling', '13:24', '13:54'],
      ['reopened', '13:50', null],
      ['normal', '14:24', null],
    ]);
  });

  it('starts after the service date, so the clock jumps forward and a "today" HNO→DNA search finds SE1', () => {
    expect(vnToday(s.clockStart)).toBe(addDays(DATE, 1));
    const se1 = searchJourneys(trains, 'HNO', 'DNA', DATE).find((j) => j.trainCode === 'SE1');
    expect(se1?.serviceDate).toBe(DATE);
  });
});

describe('buildHaiVan: live state on the engine', () => {
  it('T0: SE1 is stopped just short of the tree, between Lăng Cô and Đà Nẵng', () => {
    const st = stateAt('SE1', at(0));
    expect(st).toMatchObject({ phase: 'stopped', delayMin: 10, prev: { code: 'LCO' }, next: { code: 'DNA' }, incidentIds: [incident.id] });
    expect(Math.abs(st.km - incident.km)).toBeLessThanOrEqual(0.1);
    expect(st.km).toBeLessThanOrEqual(incident.km);
  });

  it('SE4 is stopped on the line between the site and Đà Nẵng', () => {
    for (const min of [2, 30, 59]) {
      const st = stateAt('SE4', at(min));
      expect(st).toMatchObject({ phase: 'stopped', atStationCode: null, prev: { code: 'DNA' }, next: { code: 'LCO' } });
      expect(st.km).toBeGreaterThan(incident.km);
      expect(st.km).toBeLessThan(791);
    }
  });

  it('SE2 is held at Đà Nẵng from its scheduled departure', () => {
    const hold = s.events.find((e) => e.trainCode === 'SE2' && e.kind === 'stop')!;
    expect(hm(hold.at)).toBe('13:21');
    expect(stateAt('SE2', new Date(hold.at.getTime() - MIN))).toMatchObject({ phase: 'running', delayMin: 0 });
    expect(stateAt('SE2', hold.at)).toMatchObject({ phase: 'stopped', atStationCode: 'DNA' });
    expect(stateAt('SE2', at(45))).toMatchObject({ phase: 'stopped', atStationCode: 'DNA' });
  });

  it('every stopped run has a resume estimate once one is given, until it moves again', () => {
    for (const min of [12, 27, 30, 56, 58, 60]) {
      for (const code of ['SE1', 'SE4', 'SE2']) {
        const st = stateAt(code, at(min));
        if (st.phase === 'stopped') expect(st.expectedResumeAt, `${code} at T0+${min}`).not.toBeNull();
      }
    }
  });

  it('after the resumes all three run late, their times moved by the stop', () => {
    const stopMin = (code: string) => {
      const stop = s.events.find((e) => e.trainCode === code && e.kind === 'stop')!;
      const resume = s.events.find((e) => e.trainCode === code && e.kind === 'resume')!;
      return (resume.at.getTime() - stop.at.getTime()) / MIN;
    };
    const after = at(62);
    const se1 = stateAt('SE1', after);
    const se4 = stateAt('SE4', after);
    const se2 = stateAt('SE2', after);
    expect([se1, se4, se2].map((x) => [x.phase, x.status, x.delayMin])).toEqual([
      ['running', 'delayed', 68],
      ['running', 'delayed', 58],
      ['running', 'delayed', 35],
    ]);
    const before = (code: string) => stateAt(code, at(-1));
    const moved = (code: string, station: string, st: RunState) =>
      (expectedAt(st, station)!.getTime() - expectedAt(before(code), station)!.getTime()) / MIN;
    expect(moved('SE1', 'DNA', se1)).toBe(stopMin('SE1'));
    expect(moved('SE2', 'DNA', se2)).toBe(stopMin('SE2'));
    expect(moved('SE4', 'HUE', se4)).toBe(stopMin('SE4'));
    expect([hm(expectedAt(se1, 'DNA')), hm(expectedAt(se2, 'DNA')), hm(expectedAt(se4, 'HUE'))]).toEqual(['14:37', '13:56', '16:08']);
  });

  it('the 63-min report moves SE1 on; at normal operations no run is held by the incident', () => {
    const st = stateAt('SE1', at(75));
    expect(st.delayMin).toBe(63);
    expect(hm(expectedAt(st, 'DNA'))).toBe('14:32');
    for (const code of ['SE1', 'SE4', 'SE2']) expect(stateAt(code, at(90)).incidentIds).toEqual([]);
  });
});

describe('buildHaiVan: the other trains', () => {
  const SITE_CLOSED_MIN = 56;
  const eventsOf = (sc: Scenario, code: string, serviceDate: string) =>
    sc.events.filter((e) => e.trainCode === code && e.serviceDate === serviceDate).map(toEvent);
  /** The runs that get to the site while the line is closed, by the engine. */
  const crossings = (sc: Scenario, of: Train[], events = (code: string, date: string) => eventsOf(sc, code, date)) => {
    const from = sc.incidents[0]!.announcedAt;
    return of.flatMap((train) =>
      candidateServiceDates(train, from).flatMap((serviceDate) => {
        const min = timeAtKm({ train, serviceDate, line, events: events(train.code, serviceDate) }, SITE_KM);
        const after = min ? (min.getTime() - from.getTime()) / MIN : -1;
        return after >= 0 && after <= SITE_CLOSED_MIN ? [train.code] : [];
      }),
    );
  };
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((d) => addDays(DATE, d));
  /** A train with another code and its times moved by `min`. */
  const moved = (from: string, code: string, min: number): Train => {
    const train = trainOf(from);
    const shift = (m: number | null) => (m === null ? null : m + min);
    return { ...train, code, stops: train.stops.map((x) => ({ ...x, arrMin: shift(x.arrMin), depMin: shift(x.depMin) })) };
  };
  const rowsOf = (sc: Scenario, code: string) => sc.events.filter((e) => e.trainCode === code).map((e) => [e.kind, hm(e.at)]);

  it.each(weekdays)('no run crosses the site from T0 until the line reopens (SE1 of %s)', (date) => {
    const sc = buildHaiVan(input(date));
    expect(crossings(sc, trains, () => [])).toContain('SE17'); // on the timetable alone
    expect(crossings(sc, trains)).toEqual([]);
  });

  it.each(weekdays)('no run leaves its last stop before the site while the line is closed (SE1 of %s)', (date) => {
    const sc = buildHaiVan(input(date));
    const leaving = (events: (code: string, date: string) => RunEvent[]) =>
      trains.flatMap((train) =>
        candidateServiceDates(train, sc.incidents[0]!.announcedAt).flatMap((serviceDate) => {
          const from = sc.incidents[0]!.announcedAt.getTime();
          const run = { train, serviceDate, line, events: events(train.code, serviceDate) };
          if (!timeAtKm(run, SITE_KM)) return [];
          const { stops, direction } = runState(run, new Date(from + 90 * MIN));
          const last = stops.filter((x) => (direction === 'south' ? x.km < SITE_KM : x.km > SITE_KM)).at(-1)!;
          const after = (last.expectedAt!.getTime() - from) / MIN;
          return after >= 0 && after < SITE_CLOSED_MIN ? [train.code] : [];
        }),
      );
    expect(leaving(() => []).sort()).toEqual(['SE2', 'SE24']); // on the timetable alone
    expect(leaving((code, d) => eventsOf(sc, code, d))).toEqual([]);
  });

  it('every run it stops moves again', () => {
    for (const code of new Set(s.events.map((e) => e.trainCode))) {
      const kinds = s.events.filter((e) => e.trainCode === code && e.kind !== 'delay').map((e) => e.kind);
      expect(kinds, code).toEqual(['stop', 'resume']);
    }
  });

  it('SE17 stops just short of the site and moves again after SE2', () => {
    expect(rowsOf(s, 'SE17')).toEqual([['stop', '13:38'], ['resume', '13:59']]);
    const st = stateAt('SE17', at(50));
    expect(st).toMatchObject({ phase: 'stopped', atStationCode: null, prev: { code: 'LCO' }, next: { code: 'DNA' }, incidentIds: [incident.id] });
    expect(st.km).toBeLessThan(SITE_KM);
    expect(SITE_KM - st.km).toBeLessThan(1);
    expect(stateAt('SE17', at(65))).toMatchObject({ phase: 'running', delayMin: 21 });
  });

  it('leaves alone a run already past its last stop that gets there after the line reopens', () => {
    expect(rowsOf(s, 'SE11')).toEqual([]); // left Huế 11:31, at the site 14:00
  });

  it('gives SE1, SE4 and SE2 the rows and notices they have without the others', () => {
    const alone = buildHaiVan(input(DATE, 'n1', northSouth));
    const three = ['SE1', 'SE4', 'SE2'];
    expect(new Set(alone.events.map((e) => e.trainCode))).toEqual(new Set(three));
    expect(s.events.filter((e) => three.includes(e.trainCode))).toEqual(alone.events);
    expect([s.incidents, s.updates, s.clockStart]).toEqual([alone.incidents, alone.updates, alone.clockStart]);
    const own = (sc: Scenario) => noticesByStep(sc).flat().filter((n) => n.trainCode === null || three.includes(n.trainCode));
    const bare = ({ affected: _a, ...n }: NoticeDto) => n; // a stage notice lists every stopped run
    expect(own(s).map(bare)).toEqual(own(alone).map(bare));
  });

  it.each(weekdays)('holds SE24 at Đà Nẵng from its departure, then lets it go after SE17 (SE1 of %s)', (date) => {
    const sc = buildHaiVan(input(date));
    expect(rowsOf(sc, 'SE17')).toEqual([['stop', '13:38'], ['resume', '13:59']]);
    expect(rowsOf(sc, 'SE24')).toEqual([['stop', '13:38'], ['resume', '14:02']]);
    const from = sc.incidents[0]!.announcedAt.getTime();
    expect(stateAt('SE24', new Date(from + 50 * MIN), sc)).toMatchObject({ phase: 'stopped', atStationCode: 'DNA', delayMin: 6 });
    expect(stateAt('SE24', new Date(from + 68 * MIN), sc)).toMatchObject({ phase: 'running', delayMin: 24 });
    const titles = new Map(sc.steps.map((x) => [hm(x.at), [x.titleVi, x.titleEn]]));
    expect(titles.get('13:38')).toEqual([
      'SE17 dừng giữa đường; SE24 bị giữ ở ga Đà Nẵng',
      'SE17 stops on the line; SE24 held at Da Nang',
    ]);
    expect(titles.get('13:59')).toEqual(['SE17 chạy lại', 'SE17 moves again']);
    expect(titles.get('14:02')).toEqual(['SE24 rời ga Đà Nẵng', 'SE24 leaves Da Nang']);
  });

  it('gives one step to reports at the same instant', () => {
    // At the site 13:21:39, so it stops as SE2 is held.
    const sc = buildHaiVan(input(DATE, 'n1', [...trains, moved('SE17', 'SE91', -17)]));
    expect(rowsOf(sc, 'SE91')[0]).toEqual(['stop', '13:21']);
    const instants = sc.steps.map((x) => x.at.getTime());
    expect(new Set(instants).size).toBe(instants.length);
    expect(sc.steps.find((x) => hm(x.at) === '13:21')).toMatchObject({
      titleVi: 'SE2 bị giữ ở ga Đà Nẵng; SE91 dừng giữa đường',
      titleEn: 'SE2 held at Da Nang; SE91 stops on the line',
    });
  });
});

describe('SE24 at Đà Nẵng, where it stands from 12:44 to 13:38', () => {
  const times = (code: string, now: Date) => {
    const x = stateAt(code, now).stops.find((e) => e.stationCode === 'DNA')!;
    return { arrive: [hm(x.scheduledArriveAt), hm(x.expectedArriveAt)], leave: [hm(x.scheduledAt), hm(x.expectedAt)] };
  };

  it('arrives at 12:44 before, while it stands and when it is held', () => {
    expect(times('SE24', at(-30))).toEqual({ arrive: ['12:44', '12:44'], leave: ['13:38', '13:38'] });
    expect(times('SE24', at(0))).toEqual({ arrive: ['12:44', '12:44'], leave: ['13:38', '13:38'] });
    expect(times('SE24', at(50))).toEqual({ arrive: ['12:44', '12:44'], leave: ['13:38', '13:54'] }); // the reopening estimate
    expect(times('SE24', at(80))).toEqual({ arrive: ['12:44', '12:44'], leave: ['13:38', '14:02'] });
  });

  it('SE1 has one time there, as before', () => {
    expect(times('SE1', at(58))).toEqual({ arrive: ['13:29', '14:37'], leave: ['13:29', '14:37'] });
  });
});

describe('buildHaiVan: notices', () => {
  const steps = noticesByStep(s);
  const label = (n: NoticeDto) => (n.trainCode ? `${n.kind} ${n.trainCode}` : `${n.kind} ${n.stage}`);

  it('gives each step its notices', () => {
    expect(steps.map((list) => list.map(label))).toEqual([
      ['delay SE1'],
      ['incident_stage announced', 'stopped SE1'],
      ['stopped SE4'],
      ['incident_stage handling'],
      ['stopped SE2'],
      ['resume_estimate SE1', 'resume_estimate SE4', 'resume_estimate SE2'],
      ['stopped SE17', 'stopped SE24'],
      ['incident_stage reopened'],
      ['resumed SE1'],
      ['resumed SE4'],
      ['resumed SE2'],
      ['resumed SE17'],
      ['resumed SE24'],
      [],
      ['incident_stage normal'],
    ]);
  });

  it('tells a passenger following SE1 one notice per step that concerns it', () => {
    expect(steps.map((list) => forSE1(list).map((n) => n.kind))).toEqual([
      ['delay'],
      ['stopped'],
      [],
      ['incident_stage'],
      [],
      ['resume_estimate'],
      [],
      ['incident_stage'],
      ['resumed'],
      [],
      [],
      [],
      [],
      [],
      ['incident_stage'],
    ]);
    const se1 = steps.flatMap(forSE1);
    expect(se1.map((n) => n.titleVi)).toEqual([
      'SE1 chậm 10 phút',
      'SE1 đang dừng giữa Lăng Cô và Đà Nẵng',
      'Cây đổ chắn đường',
      'SE1 dự kiến chạy lại lúc 13:54',
      'Cây đổ chắn đường',
      'SE1 đã chạy lại',
      'Cây đổ chắn đường',
    ]);
    expect(se1[1]?.bodyVi).toBe('Cây đổ chắn đường tại Km 765+200 (đèo Hải Vân). Chưa có giờ chạy lại.');
    expect(se1[5]).toMatchObject({ delayMin: 68, bodyVi: 'Chậm 68 phút. Dự kiến đến Đà Nẵng 14:37.' });
  });

  it('does not notify the report below the threshold (68 → 63)', () => {
    const feed = feedOf(s);
    const i = feed.findIndex((f) => f.kind === 'run' && f.event.kind === 'delay' && f.event.delayMin === 63);
    expect(i).toBeGreaterThan(0);
    expect(buildNotices(feed[i]!, contextFor(feed, i))).toEqual([]);
  });

  it('gives two nonces disjoint row and notice ids', () => {
    const other = buildHaiVan(input(DATE, 'n2'));
    const rowIds = (sc: Scenario) => [...sc.incidents.map((x) => x.id), ...sc.updates.map((x) => x.id), ...sc.events.map((x) => x.id)];
    const noticeIds = (sc: Scenario) => noticesByStep(sc).flat().map((n) => n.id);
    const a = new Set([...rowIds(s), ...noticeIds(s)]);
    expect([...rowIds(other), ...noticeIds(other)].filter((id) => a.has(id))).toEqual([]);
    expect(noticeIds(other)).toHaveLength(noticeIds(s).length);
  });
});

describe('buildHaiVan: determinism', () => {
  it('gives the same rows for the same inputs', () => {
    expect(buildHaiVan(input())).toEqual(s);
  });

  it('shifts every time by whole days for another service date', () => {
    const days = 21; // into 2027
    const later = buildHaiVan(input(addDays(DATE, days)));
    const back = (v: unknown, key?: string): unknown => {
      if (v instanceof Date) return new Date(v.getTime() - days * 86_400_000);
      if (key === 'serviceDate' && typeof v === 'string') return addDays(v, -days);
      if (Array.isArray(v)) return v.map((x) => back(x));
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x, k)]));
      return v;
    };
    expect(back(later)).toEqual(s);
  });

  it('rejects a bad nonce or date', () => {
    expect(() => buildHaiVan(input(DATE, ''))).toThrow(RangeError);
    expect(() => buildHaiVan(input(DATE, 'a:b'))).toThrow(RangeError);
    expect(() => buildHaiVan(input('2026-02-30'))).toThrow(RangeError);
  });
});

describe('scenario registry', () => {
  it('builds by id', () => {
    expect(SCENARIO_IDS).toEqual(['hai-van']);
    expect(isScenarioId('hai-van')).toBe(true);
    expect(isScenarioId('toString')).toBe(false);
    expect(buildScenario('hai-van', input())).toEqual(s);
  });
});
