import type { RunDetailDto, RunSummaryDto, Stop, StopEstimateDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../src/lib/i18n';
import { applyLive, arrivalStop, arrivalText, liveByRun, stopTimesText, type StopTimes } from '../src/lib/live-join';
import { timelineRows, type StopRow } from '../src/lib/timeline';

const STOPS: Stop[] = [
  { stationCode: 'HNO', seq: 0, dayOffset: 0, arrMin: null, depMin: 1305, km: 0 },
  { stationCode: 'NDI', seq: 1, dayOffset: 0, arrMin: null, depMin: 1406, km: 87 },
  { stationCode: 'VIN', seq: 2, dayOffset: 1, arrMin: null, depMin: 208, km: 319 },
  { stationCode: 'HUE', seq: 3, dayOffset: 1, arrMin: null, depMin: 630, km: 688 },
];

const est = (stationCode: string, km: number, passed: boolean, delayMin: number, expectedAt: string | null): StopEstimateDto => ({
  stationCode,
  km,
  scheduledAt: '2026-12-10T12:00:00.000Z',
  expectedAt,
  notBefore: null,
  // No arrival published: one time for both.
  scheduledArriveAt: '2026-12-10T12:00:00.000Z',
  expectedArriveAt: expectedAt,
  arriveNotBefore: null,
  delayMin,
  passed,
});

const run = (over: Partial<RunDetailDto>): RunDetailDto =>
  ({
    trainCode: 'SE1',
    serviceDate: '2026-12-10',
    phase: 'running',
    status: 'delayed',
    delayMin: 20,
    km: 150,
    kmLabel: 'Km 150+000',
    prev: { code: 'NDI', km: 87 },
    next: { code: 'VIN', km: 319 },
    atStationCode: null,
    stops: [
      est('HNO', 0, true, 0, '2026-12-10T12:45:00.000Z'),
      est('NDI', 87, true, 0, '2026-12-10T16:26:00.000Z'),
      est('VIN', 319, false, 20, '2026-12-10T19:48:00.000Z'),
      est('HUE', 688, false, 20, null),
    ],
    ...over,
  }) as RunDetailDto;

const kinds = (rows: ReturnType<typeof timelineRows>) => rows.map((r) => (r.kind === 'stop' ? r.stop.stationCode : r.kind));
const label = (x: StopTimes) => (x.kind === 'one' ? (x.time ? `E ${x.time}` : 'E ?') : x.kind);

describe('liveByRun', () => {
  it('keys runs by train and service date', () => {
    const a = { trainCode: 'SE1', serviceDate: '2026-12-10' } as RunSummaryDto;
    const m = liveByRun([a]);
    expect(m.get('SE1@2026-12-10')).toBe(a);
    expect(m.get('SE1@2026-12-11')).toBeUndefined();
  });
});

describe('applyLive', () => {
  it('marks passed stops, fills expected for delayed stops ahead, and inserts the here row', () => {
    const rows = applyLive(timelineRows(STOPS), run({}), label);
    expect(kinds(rows)).toEqual(['HNO', 'NDI', 'here', 'day', 'VIN', 'HUE']);
    const stops = rows.filter((r): r is StopRow => r.kind === 'stop');
    expect(stops.map((s) => s.passed)).toEqual([true, true, false, false]);
    expect(stops[2]!.expected).toBe('E 02:48');
    expect(stops[3]!.expected).toBe('E ?');
    expect(stops[0]!.expected).toBeUndefined();
    const here = rows.find((r) => r.kind === 'here');
    expect(here).toMatchObject({ place: { kind: 'km', label: 'Km 150+000' } });
  });

  it('places the here row by its section on a line without km markers', () => {
    const rows = applyLive(timelineRows(STOPS), run({ kmLabel: null }), label);
    expect(rows.find((r) => r.kind === 'here')).toMatchObject({ place: { kind: 'section', a: 'NDI', b: 'VIN' } });
  });

  it('shows no expected text for a stop that is on time', () => {
    const r = run({ stops: [est('HNO', 0, true, 0, null), est('NDI', 87, false, 0, '2026-12-10T16:26:00.000Z'), est('VIN', 319, false, 0, '2026-12-10T19:48:00.000Z'), est('HUE', 688, false, 0, '2026-12-11T03:30:00.000Z')] });
    const rows = applyLive(timelineRows(STOPS), r, label);
    expect(rows.filter((x): x is StopRow => x.kind === 'stop').every((s) => s.expected === undefined)).toBe(true);
  });

  it('adds no here row when the train is at a station, not started, or arrived', () => {
    expect(applyLive(timelineRows(STOPS), run({ atStationCode: 'NDI' }), label).some((r) => r.kind === 'here')).toBe(false);
    expect(applyLive(timelineRows(STOPS), run({ phase: 'not_started' }), label).some((r) => r.kind === 'here')).toBe(false);
    expect(applyLive(timelineRows(STOPS), run({ phase: 'arrived' }), label).some((r) => r.kind === 'here')).toBe(false);
  });

  it('leaves rows untouched without live data', () => {
    const rows = timelineRows(STOPS);
    expect(applyLive(rows, undefined, label)).toBe(rows);
  });
});

describe('arrivalStop', () => {
  const stops = run({}).stops;
  it('finds the passenger destination, else the terminus', () => {
    expect(arrivalStop(stops, 'VIN')?.stationCode).toBe('VIN');
    expect(arrivalStop(stops, 'XXX')?.stationCode).toBe('HUE');
    expect(arrivalStop(stops, undefined)?.stationCode).toBe('HUE');
    expect(arrivalStop([], 'VIN')).toBeNull();
  });
});

// SE24 stands at Đà Nẵng from 12:44 to 13:38; Huế has a stop of 5 minutes, 16:47 to 16:52.
const SE24_STOPS: Stop[] = [
  { stationCode: 'QNG', seq: 0, dayOffset: 0, arrMin: null, depMin: 497, km: 0 },
  { stationCode: 'DNA', seq: 1, dayOffset: 0, arrMin: 764, depMin: 818, km: 137 },
  { stationCode: 'HUE', seq: 2, dayOffset: 0, arrMin: 1007, depMin: 1012, km: 240 },
  { stationCode: 'HNO', seq: 3, dayOffset: 0, arrMin: 1400, depMin: null, km: 900 },
];
const vn = (hhmm: string) => new Date(`2026-12-12T${hhmm}:00+07:00`).toISOString();
type Times = [arrive: string, leave: string];
const both = (code: string, scheduled: Times, expected: [string | null, string | null], delayMin: number, passed = false): StopEstimateDto => ({
  stationCode: code,
  km: 0,
  scheduledAt: vn(scheduled[1]),
  expectedAt: expected[1] && vn(expected[1]),
  notBefore: null,
  scheduledArriveAt: vn(scheduled[0]),
  expectedArriveAt: expected[0] && vn(expected[0]),
  arriveNotBefore: null,
  delayMin,
  passed,
});
/** An answer of an API from before arrivals had their own times. */
const old = ({ scheduledArriveAt: _s, expectedArriveAt: _e, arriveNotBefore: _n, ...stop }: StopEstimateDto) => stop as StopEstimateDto;
const DNA: Times = ['12:44', '13:38'];
const se24 = (dna: StopEstimateDto, over: Partial<RunDetailDto> = {}) =>
  run({
    trainCode: 'SE24',
    prev: { code: 'QNG', km: 928 },
    next: { code: 'DNA', km: 791 },
    stops: [both('QNG', ['08:17', '08:17'], ['08:17', '08:17'], 0, true), dna, both('HUE', ['16:47', '16:52'], ['16:47', '16:52'], 0), both('HNO', ['23:20', '23:20'], ['23:20', '23:20'], 0)],
    ...over,
  });
const onTime = both('DNA', DNA, ['12:44', '13:38'], 0);
const late = both('DNA', DNA, ['13:04', '13:58'], 20);
const held = both('DNA', DNA, ['12:44', null], 16);

describe('arrivalText', () => {
  const { t } = createI18n('vi');
  const en = createI18n('en').t;
  const nameOf = (code: string) => (code === 'DNA' ? 'Đà Nẵng' : code);

  it('tells the arrival, not the departure', () => {
    expect(arrivalText(t, se24(onTime), 'DNA', nameOf)).toBe('Đến Đà Nẵng dự kiến 12:44 (lịch 12:44)');
    expect(arrivalText(t, se24(late), 'DNA', nameOf)).toBe('Đến Đà Nẵng dự kiến 13:04 (lịch 12:44)');
    expect(arrivalText(t, se24(both('DNA', DNA, [null, null], 5)), 'DNA', nameOf)).toBe('Đến Đà Nẵng chưa xác định (lịch 12:44)');
  });
  it('says the train is there while it stands or is held there', () => {
    for (const dna of [onTime, late, held]) {
      expect(arrivalText(t, se24(dna, { atStationCode: 'DNA' }), 'DNA', nameOf)).toBe('Tàu đang ở ga Đà Nẵng');
    }
    expect(arrivalText(en, se24(held, { atStationCode: 'DNA' }), 'DNA', nameOf)).toBe('The train is at Đà Nẵng');
    expect(arrivalText(t, se24(held, { atStationCode: 'DNA' }), 'HUE', nameOf)).toBe('Đến HUE dự kiến 16:47 (lịch 16:47)');
  });
  it('falls back to the one time an older API gives', () => {
    expect(arrivalText(t, se24(old(late)), 'DNA', nameOf)).toBe('Đến Đà Nẵng dự kiến 13:58 (lịch 13:38)');
  });
  it('is nothing once the run has arrived', () => {
    expect(arrivalText(t, se24(late, { phase: 'arrived' }), 'DNA', nameOf)).toBeNull();
  });
});

describe('applyLive where a stop has an arrival and a departure', () => {
  const { t } = createI18n('vi');
  const dnaText = (live: RunDetailDto, opts: Parameters<typeof timelineRows>[1] = {}) => {
    const rows = applyLive(timelineRows(SE24_STOPS, opts), live, (x) => stopTimesText(t, x));
    return rows.find((r): r is StopRow => r.kind === 'stop' && r.stop.stationCode === 'DNA')!.expected;
  };

  it('names both expected times on the way, none when on time', () => {
    expect(dnaText(se24(onTime))).toBeUndefined();
    expect(dnaText(se24(late))).toBe('Dự kiến đến 13:04, đi 13:58');
    expect(dnaText(se24(both('DNA', DNA, [null, null], 5)))).toBe('Chưa xác định');
  });
  it('gives only the departure when boarding there, or while the train stands there', () => {
    expect(dnaText(se24(late), { from: 'DNA', to: 'HNO' })).toBe('Dự kiến 13:58');
    expect(dnaText(se24(late, { atStationCode: 'DNA' }))).toBe('Dự kiến đi 13:58');
    expect(dnaText(se24(held, { atStationCode: 'DNA' }))).toBe('Chưa rõ giờ đi');
  });
  it('gives only the arrival when alighting there, and says so once the train is there', () => {
    const to = { from: 'QNG', to: 'DNA' };
    expect(dnaText(se24(late), to)).toBe('Dự kiến 13:04');
    expect(dnaText(se24(held, { atStationCode: 'DNA' }), to)).toBe('Tàu đang ở ga này');
  });
  it('takes the time of an older API for the departure', () => {
    expect(dnaText(se24(old(late)))).toBe('Dự kiến đi 13:58');
  });
});
