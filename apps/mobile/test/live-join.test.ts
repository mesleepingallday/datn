import type { RunDetailDto, RunSummaryDto, Stop, StopEstimateDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { applyLive, arrivalStop, liveByRun } from '../src/lib/live-join';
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
const label = (time: string | null) => (time ? `E ${time}` : 'E ?');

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
