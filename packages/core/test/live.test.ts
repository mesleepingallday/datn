import { describe, expect, it } from 'vitest';
import { formatVnLocal, runState, type RunEvent, type RunInput, type RunState, type Train } from '../src/index';
import { liveLine, liveSE3, liveSE4, liveSE9, vn } from './fixtures';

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
