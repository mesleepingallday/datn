import { describe, expect, it } from 'vitest';
import {
  candidateServiceDates,
  formatVnLocal,
  isOnLine,
  runState,
  timeAtKm,
  type Incident,
  type IncidentStage,
  type RunEvent,
  type RunInput,
  type RunState,
  type Train,
} from '../src/index';
import { liveLine, liveSE3, liveSE4, liveSE9, vn } from './fixtures';

const delay = (at: string, delayMin: number): RunEvent => ({ kind: 'delay', at: vn(at), delayMin });
const stop = (at: string, incidentId: string | null = null, expectedResumeAt: string | null = null): RunEvent => ({
  kind: 'stop',
  at: vn(at),
  incidentId,
  expectedResumeAt: expectedResumeAt === null ? null : vn(expectedResumeAt),
});
const resume = (at: string): RunEvent => ({ kind: 'resume', at: vn(at) });

/** The Hải Vân fallen-tree incident with updates `[at, stage, expectedClearAt]`. */
const haiVan = (updates: [string, IncidentStage, string | null][]): ReadonlyMap<string, Incident> =>
  new Map([
    [
      'inc-1',
      {
        id: 'inc-1',
        kind: 'fallen_tree',
        km: 765.2,
        kmEnd: null,
        titleVi: 'Cây đổ chắn đường',
        titleEn: 'Fallen tree blocking the line',
        placeVi: 'đèo Hải Vân',
        placeEn: 'Hải Vân pass',
        announcedAt: vn(updates[0]?.[0] ?? '2026-12-11 09:00'),
        updates: updates.map(([at, stage, clear]) => ({
          at: vn(at),
          stage,
          messageVi: '',
          messageEn: '',
          expectedClearAt: clear === null ? null : vn(clear),
        })),
      },
    ],
  ]);

// liveSE3 on 10 Dec: HNO 10/12 19:00 · VIN 01:00 · (DHA) · HUE 08:00 · DNA 10:00 · NTR 20:00 · SGO 12/12 05:00.
const run = (train: Train, serviceDate: string, events: RunEvent[] = [], extra: Pick<RunInput, 'incidents'> = {}): RunInput => ({
  train,
  serviceDate,
  line: liveLine,
  events,
  ...extra,
});
const se3 = (events: RunEvent[] = [], extra: Pick<RunInput, 'incidents'> = {}) => run(liveSE3, '2026-12-10', events, extra);

/** One row per stop: code, passed, expected VN time (or `≥ notBefore`), delay. */
const rows = (s: RunState) =>
  s.stops.map((x) => [
    x.stationCode,
    x.passed,
    x.expectedAt ? formatVnLocal(x.expectedAt) : `≥ ${x.notBefore ? formatVnLocal(x.notBefore) : '?'}`,
    x.delayMin,
  ]);

describe('runState: timetable position', () => {
  it('has not started before departure and waits to reach its origin', () => {
    const s = runState(se3(), vn('2026-12-10 18:00'));
    expect(s).toMatchObject({
      trainCode: 'SE3',
      serviceDate: '2026-12-10',
      phase: 'not_started',
      status: 'not_started',
      delayMin: 0,
      km: 0,
      direction: 'south',
      prev: null,
      atStationCode: null,
      stoppedSince: null,
      expectedResumeAt: null,
      incidentIds: [],
      lastReportAt: null,
    });
    expect(s.next).toEqual({ code: 'HNO', km: 0 });
    expect(s.nextStop?.stationCode).toBe('HNO');
    expect(rows(s)).toEqual([
      ['HNO', false, '2026-12-10 19:00', 0],
      ['VIN', false, '2026-12-11 01:00', 0],
      ['HUE', false, '2026-12-11 08:00', 0],
      ['DNA', false, '2026-12-11 10:00', 0],
      ['NTR', false, '2026-12-11 20:00', 0],
      ['SGO', false, '2026-12-12 05:00', 0],
    ]);
  });

  it('resolves stop times on the service date plus each day offset, at line km', () => {
    const s = runState(se3(), vn('2026-12-10 18:00'));
    expect(s.stops.map((x) => [x.stationCode, x.km, x.scheduledAt.toISOString()])).toEqual([
      ['HNO', 0, '2026-12-10T12:00:00.000Z'],
      ['VIN', 319, '2026-12-10T18:00:00.000Z'],
      ['HUE', 688, '2026-12-11T01:00:00.000Z'],
      ['DNA', 791, '2026-12-11T03:00:00.000Z'],
      ['NTR', 1315, '2026-12-11T13:00:00.000Z'],
      ['SGO', 1726, '2026-12-11T22:00:00.000Z'],
    ]);
  });

  it('interpolates km between stops and marks the stops behind as passed', () => {
    // Halfway through Huế 08:00 (Km 688) → Đà Nẵng 10:00 (Km 791).
    const s = runState(se3(), vn('2026-12-11 09:00'));
    expect(s).toMatchObject({ phase: 'running', status: 'on_time', delayMin: 0, km: 739.5, atStationCode: null });
    expect(s.prev).toEqual({ code: 'HUE', km: 688 });
    expect(s.next).toEqual({ code: 'DNA', km: 791 });
    expect(s.nextStop).toMatchObject({ stationCode: 'DNA', delayMin: 0, passed: false });
    expect(rows(s)).toEqual([
      ['HNO', true, '2026-12-10 19:00', 0],
      ['VIN', true, '2026-12-11 01:00', 0],
      ['HUE', true, '2026-12-11 08:00', 0],
      ['DNA', false, '2026-12-11 10:00', 0],
      ['NTR', false, '2026-12-11 20:00', 0],
      ['SGO', false, '2026-12-12 05:00', 0],
    ]);
  });

  it('counts a station the train runs through as prev/next but never as nextStop', () => {
    // Vinh 01:00 (Km 319) → Huế 08:00 (Km 688) runs through Đông Hà (Km 622).
    const before = runState(se3(), vn('2026-12-11 04:30'));
    expect(before.km).toBe(503.5);
    expect([before.prev?.code, before.next?.code, before.nextStop?.stationCode]).toEqual(['VIN', 'DHA', 'HUE']);
    const after = runState(se3(), vn('2026-12-11 07:00'));
    expect(after.km).toBeCloseTo(635.2857, 4);
    expect([after.prev?.code, after.next?.code, after.nextStop?.stationCode]).toEqual(['DHA', 'HUE', 'HUE']);
  });

  it('orders several stations run through in travel order, both ways', () => {
    // Đà Nẵng (Km 791) and Nha Trang (Km 1315) have Quảng Ngãi (928) and Diêu Trì (1096) between them.
    const south = runState(se3(), vn('2026-12-11 14:00')); // DNA 10:00 → NTR 20:00, 40 %
    expect(south.km).toBeCloseTo(1000.6, 6);
    expect([south.prev?.code, south.next?.code]).toEqual(['QNG', 'DTR']);
    const se4 = (local: string) => runState(run(liveSE4, '2026-12-10'), vn(local)); // NTR 03:00 → DNA 09:30
    expect([se4('2026-12-11 05:00').prev?.code, se4('2026-12-11 05:00').next?.code]).toEqual(['NTR', 'DTR']);
    expect([se4('2026-12-11 07:00').prev?.code, se4('2026-12-11 07:00').next?.code]).toEqual(['DTR', 'QNG']);
  });

  it('is at a stop at its scheduled instant, not yet past it', () => {
    const s = runState(se3(), vn('2026-12-11 08:00'));
    expect(s).toMatchObject({ phase: 'running', km: 688, atStationCode: 'HUE' });
    expect([s.prev?.code, s.next?.code, s.nextStop?.stationCode]).toEqual(['DHA', 'DNA', 'HUE']);
    expect(s.stops.find((x) => x.stationCode === 'HUE')?.passed).toBe(false);
  });

  it('is at its origin at the departure instant', () => {
    const s = runState(se3(), vn('2026-12-10 19:00'));
    expect(s).toMatchObject({ phase: 'running', km: 0, atStationCode: 'HNO', prev: null });
    expect(s.next?.code).toBe('VIN');
    expect(s.stops[0]?.passed).toBe(false);
  });

  it('runs north with km decreasing and stations in travel order', () => {
    // liveSE4 on 10 Dec: SGO 19:00 · NTR 03:00 · DNA 09:30 · HUE 11:30 · (DHA) · VIN 18:30 · HNO 12/12 00:30.
    const at = (local: string) => runState(run(liveSE4, '2026-12-10'), vn(local));
    const s = at('2026-12-11 10:30');
    expect(s).toMatchObject({ direction: 'north', km: 739.5 });
    expect(s.prev).toEqual({ code: 'DNA', km: 791 });
    expect(s.next).toEqual({ code: 'HUE', km: 688 });
    expect(s.nextStop?.stationCode).toBe('HUE');
    expect(s.stops.map((x) => [x.stationCode, x.km])).toEqual([
      ['SGO', 1726],
      ['NTR', 1315],
      ['DNA', 791],
      ['HUE', 688],
      ['VIN', 319],
      ['HNO', 0],
    ]);
    const nearHue = at('2026-12-11 12:00');
    expect(nearHue.km).toBeCloseTo(661.6429, 4);
    expect([nearHue.prev?.code, nearHue.next?.code]).toEqual(['HUE', 'DHA']);
    const pastDongHa = at('2026-12-11 16:00');
    expect(pastDongHa.km).toBeCloseTo(450.7857, 4);
    expect([pastDongHa.prev?.code, pastDongHa.next?.code]).toEqual(['DHA', 'VIN']);
  });

  it('keeps running across two midnights', () => {
    // Nha Trang 11/12 20:00 (Km 1315) → Sài Gòn 12/12 05:00 (Km 1726), two thirds of the way.
    const s = runState(se3(), vn('2026-12-12 02:00'));
    expect(s).toMatchObject({ phase: 'running', km: 1589 });
    expect([s.prev?.code, s.next?.code, s.nextStop?.stationCode]).toEqual(['NTR', 'SGO', 'SGO']);
  });

  it('has arrived once it reaches the terminus, every stop passed', () => {
    const s = runState(se3(), vn('2026-12-12 06:00'));
    expect(s).toMatchObject({
      phase: 'arrived',
      status: 'arrived',
      km: 1726,
      next: null,
      atStationCode: null,
      nextStop: null,
    });
    expect(s.prev).toEqual({ code: 'SGO', km: 1726 });
    expect(s.stops.every((x) => x.passed)).toBe(true);
    expect(rows(s).at(-1)).toEqual(['SGO', true, '2026-12-12 05:00', 0]);
    expect(runState(se3(), vn('2026-12-12 05:00')).phase).toBe('arrived');
    expect(runState(se3(), vn('2026-12-12 04:59')).phase).toBe('running');
  });

  it('gives two runs of one code on the line at once different states (SE9-like)', () => {
    // liveSE9: HNO 13:00 · VIN 19:00 · HUE +1 02:00 · DNA 04:00 · NTR 14:00 · SGO +2 03:30.
    const now = vn('2026-12-11 14:30');
    const older = runState(run(liveSE9, '2026-12-10'), now);
    const newer = runState(run(liveSE9, '2026-12-11'), now);
    expect(older.km).toBeCloseTo(1330.2222, 4);
    expect([older.prev?.code, older.next?.code]).toEqual(['NTR', 'SGO']);
    expect(newer.km).toBe(79.75);
    expect([newer.prev?.code, newer.next?.code]).toEqual(['HNO', 'VIN']);
    expect(runState(run(liveSE9, '2026-12-09'), now).phase).toBe('arrived');
  });
});

describe('runState: delay reports', () => {
  it('runs late after a delay report, its estimated position moved back', () => {
    const s = runState(se3([delay('2026-12-11 09:00', 30)]), vn('2026-12-11 09:00'));
    expect(s).toMatchObject({ phase: 'running', status: 'delayed', delayMin: 30, km: 713.75 });
    expect(s.lastReportAt).toEqual(vn('2026-12-11 09:00'));
    expect(rows(s)[3]).toEqual(['DNA', false, '2026-12-11 10:30', 30]);
  });

  it('is delayed from DELAYED_FROM_MIN minutes', () => {
    expect(runState(se3([delay('2026-12-11 08:30', 4)]), vn('2026-12-11 09:00')).status).toBe('on_time');
    expect(runState(se3([delay('2026-12-11 08:30', 5)]), vn('2026-12-11 09:00')).status).toBe('delayed');
  });

  it('gives each passed stop the delay in force when it was passed', () => {
    const s = runState(se3([delay('2026-12-11 00:00', 10), delay('2026-12-11 08:30', 25)]), vn('2026-12-11 09:00'));
    expect(s.km).toBeCloseTo(718.0417, 4);
    expect(rows(s)).toEqual([
      ['HNO', true, '2026-12-10 19:00', 0],
      ['VIN', true, '2026-12-11 01:10', 10],
      ['HUE', true, '2026-12-11 08:10', 10],
      ['DNA', false, '2026-12-11 10:25', 25],
      ['NTR', false, '2026-12-11 20:25', 25],
      ['SGO', false, '2026-12-12 05:25', 25],
    ]);
  });

  it('un-passes a stop when a correction puts the train back behind it, re-timing it when passed again', () => {
    const events = [delay('2026-12-11 08:10', 25)];
    expect(rows(runState(se3(events), vn('2026-12-11 08:20')))[2]).toEqual(['HUE', false, '2026-12-11 08:25', 25]);
    expect(rows(runState(se3(events), vn('2026-12-11 08:40')))[2]).toEqual(['HUE', true, '2026-12-11 08:25', 25]);
  });

  it('rounds delays to whole minutes and never goes below zero', () => {
    const tenMin40 = new Date(vn('2026-12-11 09:10').getTime() + 40_000);
    expect(runState(se3([stop('2026-12-11 09:00')]), tenMin40).delayMin).toBe(11);
    const early = runState(se3([delay('2026-12-11 08:30', -5)]), vn('2026-12-11 09:00'));
    expect(early).toMatchObject({ status: 'on_time', delayMin: 0, km: 739.5 });
    expect(rows(early)[3]).toEqual(['DNA', false, '2026-12-11 10:00', 0]);
  });

  it('ignores reports after now', () => {
    const s = runState(se3([delay('2026-12-11 08:30', 25), stop('2026-12-11 09:30', 'inc-1')]), vn('2026-12-11 09:00'));
    expect(s).toMatchObject({ phase: 'running', delayMin: 25, incidentIds: [], stoppedSince: null });
    expect(s.lastReportAt).toEqual(vn('2026-12-11 08:30'));
  });
});

describe('runState: stops and resumes', () => {
  it('stops with no resume estimate: no expected times, a lower bound that grows with now', () => {
    const events = [stop('2026-12-11 09:00', 'inc-1')];
    const s = runState(se3(events), vn('2026-12-11 09:30'));
    expect(s).toMatchObject({
      phase: 'stopped',
      status: 'stopped',
      delayMin: 30,
      km: 739.5,
      atStationCode: null,
      expectedResumeAt: null,
      incidentIds: ['inc-1'],
    });
    expect(s.stoppedSince).toEqual(vn('2026-12-11 09:00'));
    expect(s.lastReportAt).toEqual(vn('2026-12-11 09:00'));
    expect([s.prev?.code, s.next?.code]).toEqual(['HUE', 'DNA']);
    expect(s.nextStop).toMatchObject({ stationCode: 'DNA', expectedAt: null, delayMin: 30 });
    expect(rows(s)).toEqual([
      ['HNO', true, '2026-12-10 19:00', 0],
      ['VIN', true, '2026-12-11 01:00', 0],
      ['HUE', true, '2026-12-11 08:00', 0],
      ['DNA', false, '≥ 2026-12-11 10:30', 30],
      ['NTR', false, '≥ 2026-12-11 20:30', 30],
      ['SGO', false, '≥ 2026-12-12 05:30', 30],
    ]);
    const later = runState(se3(events), vn('2026-12-11 10:15'));
    expect(later.delayMin).toBe(75);
    expect(rows(later)[3]).toEqual(['DNA', false, '≥ 2026-12-11 11:15', 75]);
  });

  it('expects the stops ahead after the most recent resume estimate (incident revised)', () => {
    const input = se3([stop('2026-12-11 09:00', 'inc-1', '2026-12-11 10:00')], {
      incidents: haiVan([
        ['2026-12-11 09:00', 'announced', null],
        ['2026-12-11 09:10', 'handling', '2026-12-11 10:30'],
        ['2026-12-11 09:40', 'handling', '2026-12-11 10:45'],
      ]),
    });
    const own = runState(input, vn('2026-12-11 09:05'));
    expect(own.expectedResumeAt).toEqual(vn('2026-12-11 10:00'));
    expect(rows(own)[3]).toEqual(['DNA', false, '2026-12-11 11:00', 60]);
    const first = runState(input, vn('2026-12-11 09:20'));
    expect(first.delayMin).toBe(20);
    expect(first.expectedResumeAt).toEqual(vn('2026-12-11 10:30'));
    expect(rows(first)[3]).toEqual(['DNA', false, '2026-12-11 11:30', 90]);
    const revised = runState(input, vn('2026-12-11 09:50'));
    expect(revised.expectedResumeAt).toEqual(vn('2026-12-11 10:45'));
    expect(rows(revised)[3]).toEqual(['DNA', false, '2026-12-11 11:45', 105]);
  });

  it("keeps the stop's own estimate when it is newer than the incident's", () => {
    const input = se3([stop('2026-12-11 09:00', 'inc-1', '2026-12-11 10:00')], {
      incidents: haiVan([['2026-12-11 08:55', 'announced', '2026-12-11 10:30']]),
    });
    const s = runState(input, vn('2026-12-11 09:10'));
    expect(s.expectedResumeAt).toEqual(vn('2026-12-11 10:00'));
    expect(rows(s)[3]).toEqual(['DNA', false, '2026-12-11 11:00', 60]);
  });

  it('drops a resume estimate that has gone by while the run is still stopped', () => {
    const events = [stop('2026-12-11 09:00', null, '2026-12-11 09:30')];
    const due = runState(se3(events), vn('2026-12-11 09:30'));
    expect(due.expectedResumeAt).toEqual(vn('2026-12-11 09:30'));
    expect(rows(due)[3]).toEqual(['DNA', false, '2026-12-11 10:30', 30]);
    const stale = runState(se3(events), vn('2026-12-11 09:45'));
    expect(stale.expectedResumeAt).toBeNull();
    expect(rows(stale)[3]).toEqual(['DNA', false, '≥ 2026-12-11 10:45', 45]);
  });

  it('treats a stop report while stopped as news about the same stop', () => {
    const events = [stop('2026-12-11 09:00', 'inc-1'), stop('2026-12-11 09:20', null, '2026-12-11 10:00')];
    const s = runState(se3(events), vn('2026-12-11 09:30'));
    expect(s).toMatchObject({ delayMin: 30, incidentIds: ['inc-1'] });
    expect(s.stoppedSince).toEqual(vn('2026-12-11 09:00'));
    expect(s.expectedResumeAt).toEqual(vn('2026-12-11 10:00'));
    expect(rows(s)[3]).toEqual(['DNA', false, '2026-12-11 11:00', 60]);
  });

  it('adds the stop to the delay on resume and moves on from where it stopped', () => {
    const events = [delay('2026-12-11 08:30', 10), stop('2026-12-11 09:10', 'inc-1'), resume('2026-12-11 09:40')];
    expect(runState(se3(events), vn('2026-12-11 09:20')).km).toBe(739.5);
    expect(runState(se3(events), vn('2026-12-11 09:40'))).toMatchObject({ phase: 'running', delayMin: 40, km: 739.5 });
    const s = runState(se3(events), vn('2026-12-11 10:00'));
    expect(s).toMatchObject({ status: 'delayed', delayMin: 40, stoppedSince: null, expectedResumeAt: null, incidentIds: ['inc-1'] });
    expect(s.km).toBeCloseTo(756.6667, 4);
    expect(s.lastReportAt).toEqual(vn('2026-12-11 09:40'));
    expect(rows(s)[2]).toEqual(['HUE', true, '2026-12-11 08:00', 0]);
    expect(rows(s)[3]).toEqual(['DNA', false, '2026-12-11 10:40', 40]);
  });

  it('keeps the time a stop was passed after a later 58-minute stop', () => {
    const events = [delay('2026-12-11 07:00', 10), stop('2026-12-11 09:10'), resume('2026-12-11 10:08')];
    const s = runState(se3(events), vn('2026-12-11 10:30'));
    expect(s.delayMin).toBe(68);
    expect(rows(s)[2]).toEqual(['HUE', true, '2026-12-11 08:10', 10]);
    expect(rows(s)[3]).toEqual(['DNA', false, '2026-12-11 11:08', 68]);
  });

  it('ignores a delay report while stopped and a resume without a stop', () => {
    const stopped = runState(se3([stop('2026-12-11 09:00'), delay('2026-12-11 09:10', 5)]), vn('2026-12-11 09:30'));
    expect(stopped).toMatchObject({ phase: 'stopped', delayMin: 30 });
    const moving = runState(se3([resume('2026-12-11 09:00')]), vn('2026-12-11 09:30'));
    expect(moving).toMatchObject({ phase: 'running', delayMin: 0, km: 765.25, lastReportAt: null });
  });

  it('keeps input order for reports at the same instant', () => {
    const now = vn('2026-12-11 09:30');
    expect(runState(se3([stop('2026-12-11 09:00'), resume('2026-12-11 09:00')]), now)).toMatchObject({
      phase: 'running',
      delayMin: 0,
    });
    expect(runState(se3([resume('2026-12-11 09:00'), stop('2026-12-11 09:00')]), now)).toMatchObject({
      phase: 'stopped',
      delayMin: 30,
    });
  });

  it('is at a station while held there, and passes it when it leaves', () => {
    // liveSE4 is due to leave Đà Nẵng at 09:30 and is held there.
    const held = (events: RunEvent[], local: string) => runState(run(liveSE4, '2026-12-10', events), vn(local));
    const s = held([stop('2026-12-11 09:30', 'inc-1')], '2026-12-11 09:50');
    expect(s).toMatchObject({ phase: 'stopped', km: 791, atStationCode: 'DNA' });
    expect(s.prev).toEqual({ code: 'QNG', km: 928 });
    expect(s.next).toEqual({ code: 'HUE', km: 688 });
    expect(s.nextStop?.stationCode).toBe('DNA');
    expect(rows(s)[2]).toEqual(['DNA', false, '≥ 2026-12-11 09:50', 20]);
    const left = held([stop('2026-12-11 09:30', 'inc-1'), resume('2026-12-11 10:20')], '2026-12-11 10:30');
    expect(left).toMatchObject({ atStationCode: null, delayMin: 50 });
    expect([left.prev?.code, left.next?.code]).toEqual(['DNA', 'HUE']);
    expect(rows(left)[2]).toEqual(['DNA', true, '2026-12-11 10:20', 50]);
  });

  it('holds a run stopped before departure at its origin; departure slips only past the timetable', () => {
    const held = [stop('2026-12-10 18:30')];
    const early = runState(se3(held), vn('2026-12-10 18:45'));
    expect(early).toMatchObject({ phase: 'not_started', status: 'not_started', delayMin: 0, km: 0, atStationCode: 'HNO', prev: null });
    expect(early.next).toEqual({ code: 'VIN', km: 319 });
    expect(early.stoppedSince).toEqual(vn('2026-12-10 18:30'));
    expect(rows(early)[0]).toEqual(['HNO', false, '≥ 2026-12-10 19:00', 0]);
    const late = runState(se3(held), vn('2026-12-10 19:30'));
    expect(late).toMatchObject({ phase: 'not_started', delayMin: 30 });
    expect(rows(late)[0]).toEqual(['HNO', false, '≥ 2026-12-10 19:30', 30]);

    const released = runState(se3([...held, resume('2026-12-10 19:40')]), vn('2026-12-10 20:00'));
    expect(released).toMatchObject({ phase: 'running', delayMin: 40, atStationCode: null });
    expect(released.km).toBeCloseTo(17.7222, 4);
    expect(rows(released)[0]).toEqual(['HNO', true, '2026-12-10 19:40', 40]);
    const releasedInTime = runState(se3([...held, resume('2026-12-10 18:50')]), vn('2026-12-10 19:10'));
    expect(releasedInTime).toMatchObject({ phase: 'running', delayMin: 0 });
    expect(releasedInTime.km).toBeCloseTo(8.8611, 4);
    expect(rows(releasedInTime)[0]).toEqual(['HNO', true, '2026-12-10 19:00', 0]);
  });

  it('lists the incidents that stopped it until they are back to normal', () => {
    const input = se3([stop('2026-12-11 09:00', 'inc-1'), resume('2026-12-11 09:40')], {
      incidents: haiVan([
        ['2026-12-11 09:00', 'announced', null],
        ['2026-12-11 09:35', 'reopened', null],
        ['2026-12-11 10:30', 'normal', null],
      ]),
    });
    expect(runState(input, vn('2026-12-11 10:00')).incidentIds).toEqual(['inc-1']);
    expect(runState(input, vn('2026-12-11 10:45')).incidentIds).toEqual([]);
  });
});

describe('runState: arrival', () => {
  it('arrives with the delay it reached the terminus with', () => {
    const events = [delay('2026-12-12 04:00', 15)];
    const s = runState(se3(events), vn('2026-12-12 06:00'));
    expect(s).toMatchObject({ phase: 'arrived', delayMin: 15 });
    expect(rows(s).at(-1)).toEqual(['SGO', true, '2026-12-12 05:15', 15]);
    expect(runState(se3(events), vn('2026-12-12 05:14')).phase).toBe('running');
    expect(runState(se3(events), vn('2026-12-12 05:15')).phase).toBe('arrived');
  });

  it('ignores reports after arrival', () => {
    const s = runState(se3([delay('2026-12-12 06:00', 30), stop('2026-12-12 06:10')]), vn('2026-12-12 06:30'));
    expect(s).toMatchObject({ phase: 'arrived', delayMin: 0, stoppedSince: null, lastReportAt: null });
    expect(rows(s).at(-1)).toEqual(['SGO', true, '2026-12-12 05:00', 0]);
  });
});

/** Leaves Hà Nội at 00:30 VN (17:30Z the day before), reaches Vinh 06:30. */
const night: Train = {
  code: 'N1',
  nameVi: 'N1',
  nameEn: 'N1',
  lineId: 'BN',
  operatingDays: 127,
  stops: [
    { stationCode: 'HNO', seq: 1, dayOffset: 0, arrMin: null, depMin: 30, km: 0 },
    { stationCode: 'VIN', seq: 2, dayOffset: 0, arrMin: 6 * 60 + 30, depMin: null, km: 319 },
  ],
};

describe('candidateServiceDates', () => {
  it('lists runs that may be on the line, allowing 24 h of delay after arrival', () => {
    // At 02:00 on 12 Dec SE3 of the 10th and 11th are on the line; the 9th arrived 21 h ago.
    expect(candidateServiceDates(liveSE3, vn('2026-12-12 02:00'))).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  });

  it('skips service dates the train does not run on', () => {
    const now = vn('2026-12-13 02:00'); // a Sunday
    expect(candidateServiceDates(liveSE3, now)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    const weekdays = { ...liveSE3, operatingDays: 0b0011111 };
    expect(candidateServiceDates(weekdays, now)).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('looks back as far as the longest run needs', () => {
    // Arrives on day 3 at 20:00: the run of the 6th is still within 24 h of arrival on the 10th.
    const slow: Train = {
      ...night,
      code: 'X1',
      stops: [
        { stationCode: 'HNO', seq: 1, dayOffset: 0, arrMin: null, depMin: 8 * 60, km: 0 },
        { stationCode: 'SGO', seq: 2, dayOffset: 3, arrMin: 20 * 60, depMin: null, km: 1726 },
      ],
    };
    expect(candidateServiceDates(slow, vn('2026-12-10 10:00'))).toEqual([
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ]);
  });

  it("includes tomorrow's run once it leaves within 12 h", () => {
    expect(candidateServiceDates(night, vn('2026-12-10 12:00'))).toEqual(['2026-12-10']);
    expect(candidateServiceDates(night, vn('2026-12-10 13:00'))).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('uses VN dates at 00:30, which is 17:30Z the day before', () => {
    // liveSE4 of the 9th reaches Hà Nội 11/12 00:30; 24 h later it drops out.
    expect(candidateServiceDates(liveSE4, new Date('2026-12-11T17:30:00Z'))).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
    expect(candidateServiceDates(liveSE4, new Date('2026-12-11T17:31:00Z'))).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('finds both runs of an SE9-like train on the line in the afternoon', () => {
    const now = vn('2026-12-11 14:30');
    const dates = candidateServiceDates(liveSE9, now);
    expect(dates).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
    expect(dates.filter((d) => isOnLine(runState(run(liveSE9, d), now)))).toEqual(['2026-12-10', '2026-12-11']);
  });
});

describe('runState around 00:30 VN', () => {
  it('arrives at 00:30 VN, 17:30Z on the previous UTC day', () => {
    const se4 = run(liveSE4, '2026-12-10');
    const s = runState(se4, new Date('2026-12-11T17:30:00Z'));
    expect(s.phase).toBe('arrived');
    expect(s.stops.at(-1)?.scheduledAt.toISOString()).toBe('2026-12-11T17:30:00.000Z');
    expect(runState(se4, new Date('2026-12-11T17:29:00Z')).phase).toBe('running');
  });

  it('departs at 00:30 VN on its own service date', () => {
    const n1 = run(night, '2026-12-11');
    expect(runState(n1, new Date('2026-12-10T17:15:00Z')).phase).toBe('not_started');
    expect(runState(n1, new Date('2026-12-10T17:45:00Z')).phase).toBe('running');
  });
});

describe('isOnLine', () => {
  it('is true while running or stopped', () => {
    expect(isOnLine(runState(se3(), vn('2026-12-10 18:00')))).toBe(false);
    expect(isOnLine(runState(se3(), vn('2026-12-11 09:00')))).toBe(true);
    expect(isOnLine(runState(se3([stop('2026-12-11 09:00')]), vn('2026-12-11 09:30')))).toBe(true);
    expect(isOnLine(runState(se3(), vn('2026-12-12 06:00')))).toBe(false);
  });
});

describe('timeAtKm', () => {
  it('gives the timetable instant at a km with no reports, either way', () => {
    expect(timeAtKm(se3(), 791)).toEqual(vn('2026-12-11 10:00'));
    expect(timeAtKm(se3(), 739.5)).toEqual(vn('2026-12-11 09:00'));
    expect(timeAtKm(run(liveSE4, '2026-12-10'), 739.5)).toEqual(vn('2026-12-11 10:30'));
  });

  it('reaches a km later by the delay in force', () => {
    const late = se3([delay('2026-12-11 08:30', 10)]);
    expect(timeAtKm(late, 791)).toEqual(vn('2026-12-11 10:10'));
    const onTime = timeAtKm(se3(), 765.2);
    expect((timeAtKm(late, 765.2)?.getTime() ?? 0) - (onTime?.getTime() ?? 0)).toBe(10 * 60_000);
  });

  it('gives the time a km was actually passed', () => {
    const events = [delay('2026-12-11 08:30', 25)];
    expect(timeAtKm(se3(events), 688)).toEqual(vn('2026-12-11 08:00'));
    expect(timeAtKm(se3(events), 688, vn('2026-12-11 09:00'))).toEqual(vn('2026-12-11 08:00'));
  });

  it('is null off the route', () => {
    expect(timeAtKm(se3(), -1)).toBeNull();
    expect(timeAtKm(se3(), 1800)).toBeNull();
  });

  it('is unknown while stopped short of it with no estimate, known after the resume', () => {
    const events = [stop('2026-12-11 09:00'), resume('2026-12-11 09:30')];
    expect(timeAtKm(se3(events), 791, vn('2026-12-11 09:15'))).toBeNull();
    expect(timeAtKm(se3(events), 791, vn('2026-12-11 09:45'))).toEqual(vn('2026-12-11 10:30'));
    expect(timeAtKm(se3(events), 791)).toEqual(vn('2026-12-11 10:30'));
    const estimated = se3([stop('2026-12-11 09:00', null, '2026-12-11 09:40')]);
    expect(timeAtKm(estimated, 791, vn('2026-12-11 09:15'))).toEqual(vn('2026-12-11 10:40'));
  });

  it('gives a run held at a station the time it got there', () => {
    const held = run(liveSE4, '2026-12-10', [stop('2026-12-11 09:30', 'inc-1')]);
    expect(timeAtKm(held, 791, vn('2026-12-11 09:50'))).toEqual(vn('2026-12-11 09:30'));
  });
});

/** SE3 with a dwell: it stands at Vinh from 01:55 to 02:00. */
const dwelling: Train = {
  ...liveSE3,
  stops: liveSE3.stops.map((s) => (s.stationCode === 'VIN' ? { ...s, arrMin: 115, depMin: 120 } : s)),
};
const dwell = (events: RunEvent[] = []) => run(dwelling, '2026-12-10', events);

describe('standing at a station', () => {
  it('keeps its km at the station from arrival to departure', () => {
    for (const at of ['01:55', '01:57', '02:00']) {
      const s = runState(dwell(), vn(`2026-12-11 ${at}`));
      expect(s).toMatchObject({ phase: 'running', status: 'on_time', km: 319, atStationCode: 'VIN' });
      expect(s.prev?.code).toBe('HNO');
      expect(s.next?.code).toBe('DHA');
      expect(s.nextStop).toMatchObject({ stationCode: 'VIN', passed: false, scheduledAt: vn('2026-12-11 02:00') });
    }
  });

  it('is on a leg just before arrival and just after departure', () => {
    const before = runState(dwell(), vn('2026-12-11 01:54'));
    expect(before.atStationCode).toBeNull();
    expect(before.km).toBeCloseTo((319 * 414) / 415, 6);
    const after = runState(dwell(), vn('2026-12-11 02:01'));
    expect(after.atStationCode).toBeNull();
    expect(after.km).toBeCloseTo(319 + 369 / 360, 6);
    expect(after.nextStop?.stationCode).toBe('HUE');
  });

  it('stands later when it runs late', () => {
    const late = dwell([delay('2026-12-10 23:00', 7)]);
    expect(runState(late, vn('2026-12-11 02:01')).atStationCode).toBeNull();
    for (const at of ['02:02', '02:04', '02:07']) {
      expect(runState(late, vn(`2026-12-11 ${at}`))).toMatchObject({ phase: 'running', delayMin: 7, km: 319, atStationCode: 'VIN' });
    }
    expect(runState(late, vn('2026-12-11 02:08')).nextStop?.stationCode).toBe('HUE');
  });

  it('can be stopped while standing, and stands out the rest once it resumes', () => {
    const events = [stop('2026-12-11 01:57'), resume('2026-12-11 02:17')];
    expect(runState(dwell(events), vn('2026-12-11 02:10'))).toMatchObject({
      phase: 'stopped',
      km: 319,
      atStationCode: 'VIN',
      nextStop: { stationCode: 'VIN' },
      delayMin: 13,
      motion: null,
    });
    expect(runState(dwell(events), vn('2026-12-11 02:19'))).toMatchObject({
      phase: 'running',
      km: 319,
      atStationCode: 'VIN',
      delayMin: 20,
      motion: { toKm: 319, toAt: vn('2026-12-11 02:20') },
    });
  });

  it('reaches the km of the station on arrival', () => {
    expect(timeAtKm(dwell(), 319)).toEqual(vn('2026-12-11 01:55'));
    expect(timeAtKm(dwell([delay('2026-12-10 23:00', 7)]), 319)).toEqual(vn('2026-12-11 02:02'));
  });
});

/** The arrival at `code`: scheduled, then expected (or `≥ arriveNotBefore`), VN time. */
const arrivalAt = (s: RunState, code: string) => {
  const x = s.stops.find((e) => e.stationCode === code)!;
  const time = x.expectedArriveAt ?? x.arriveNotBefore;
  return [formatVnLocal(x.scheduledArriveAt).slice(11), `${x.expectedArriveAt ? '' : '≥ '}${time ? formatVnLocal(time).slice(11) : '?'}`];
};

describe('arrival at a stop', () => {
  const departureAt = (s: RunState, code: string) => {
    const x = s.stops.find((e) => e.stationCode === code)!;
    return x.expectedAt && formatVnLocal(x.expectedAt).slice(11);
  };

  it('is expected at the published arrival, not at the departure, the delay included', () => {
    const s = runState(dwell(), vn('2026-12-10 23:00'));
    expect([arrivalAt(s, 'VIN'), departureAt(s, 'VIN')]).toEqual([['01:55', '01:55'], '02:00']);
    const late = runState(dwell([delay('2026-12-10 22:00', 7)]), vn('2026-12-10 23:00'));
    expect([arrivalAt(late, 'VIN'), departureAt(late, 'VIN')]).toEqual([['01:55', '02:02'], '02:07']);
  });

  it('follows the resume estimate of a stopped run, and has a lower bound without one', () => {
    const at = vn('2026-12-10 23:10');
    expect(arrivalAt(runState(dwell([stop('2026-12-10 23:00', null, '2026-12-10 23:30')]), at), 'VIN')).toEqual(['01:55', '02:25']);
    expect(arrivalAt(runState(dwell([stop('2026-12-10 23:00')]), at), 'VIN')).toEqual(['01:55', '≥ 02:05']);
  });

  it('stays when the run arrived while it stands there, is held there and moves on', () => {
    const events = [delay('2026-12-10 22:00', 7), stop('2026-12-11 02:04'), resume('2026-12-11 02:24')];
    for (const at of ['02:03', '02:15', '02:26', '03:30']) {
      expect(arrivalAt(runState(dwell(events), vn(`2026-12-11 ${at}`)), 'VIN')).toEqual(['01:55', '02:02']);
    }
    const held = runState(dwell(events), vn('2026-12-11 02:15')).stops.find((x) => x.stationCode === 'VIN');
    expect(held).toMatchObject({ expectedAt: null, arriveNotBefore: null, notBefore: vn('2026-12-11 02:18') });
    // The stops ahead slip with the hold.
    expect(arrivalAt(runState(dwell(events), vn('2026-12-11 02:26')), 'HUE')).toEqual(['08:00', '08:27']);
  });

  it('is ahead again when a report puts the train back before the station', () => {
    const s = runState(dwell([delay('2026-12-11 01:57', 20)]), vn('2026-12-11 01:58'));
    expect(s.atStationCode).toBeNull();
    expect(arrivalAt(s, 'VIN')).toEqual(['01:55', '02:15']);
  });

  it('equals the other times where no arrival is published, at the origin and at the terminus', () => {
    const cases: [RunEvent[], string][] = [
      [[], '2026-12-10 18:00'],
      [[delay('2026-12-10 22:00', 7)], '2026-12-11 09:00'],
      [[stop('2026-12-11 08:00')], '2026-12-11 08:30'], // held at Huế
      [[stop('2026-12-10 18:50')], '2026-12-10 19:10'], // held at the origin
      [[stop('2026-12-11 09:00', null, '2026-12-11 09:40')], '2026-12-11 09:10'],
      [[], '2026-12-12 06:00'],
    ];
    for (const [events, at] of cases) {
      for (const x of runState(se3(events), vn(at)).stops) {
        expect([x.scheduledArriveAt, x.expectedArriveAt, x.arriveNotBefore]).toEqual([x.scheduledAt, x.expectedAt, x.notBefore]);
      }
    }
  });
});

describe('motion', () => {
  it('heads for the arrival at the next stop, delay included', () => {
    expect(runState(dwell(), vn('2026-12-10 23:00')).motion).toEqual({ toKm: 319, toAt: vn('2026-12-11 01:55') });
    expect(runState(dwell([delay('2026-12-10 23:00', 7)]), vn('2026-12-10 23:30')).motion).toEqual({
      toKm: 319,
      toAt: vn('2026-12-11 02:02'),
    });
  });

  it('heads north on a northbound run', () => {
    expect(runState(run(liveSE4, '2026-12-10'), vn('2026-12-11 10:00')).motion).toEqual({ toKm: 688, toAt: vn('2026-12-11 11:30') });
  });

  it('stays until departure while standing, then heads for the next stop', () => {
    expect(runState(dwell(), vn('2026-12-11 01:57')).motion).toEqual({ toKm: 319, toAt: vn('2026-12-11 02:00') });
    expect(runState(dwell(), vn('2026-12-11 02:00')).motion).toEqual({ toKm: 688, toAt: vn('2026-12-11 08:00') });
  });

  it('is null before departure, when stopped and after arrival', () => {
    expect(runState(dwell(), vn('2026-12-10 18:00')).motion).toBeNull();
    expect(runState(dwell([stop('2026-12-10 23:00')]), vn('2026-12-10 23:10')).motion).toBeNull();
    expect(runState(dwell(), vn('2026-12-12 05:00')).motion).toBeNull();
  });
});
