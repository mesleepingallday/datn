import type { StationCall, Stop } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { directionOf, groupCalls, locatorFraction, stationDays, trainDays } from '../src/lib/station-calls';

const KM: Record<string, number> = { HNO: 0, VIN: 319, HUE: 688, DNA: 791, SGO: 1726 };
const kmOf = (c: string) => KM[c];

const call = (
  trainCode: string,
  originCode: string,
  terminusCode: string,
  depMin: number | null,
  arrMin: number | null = null,
): StationCall => ({
  trainCode,
  nameVi: trainCode,
  nameEn: trainCode,
  originCode,
  terminusCode,
  lineId: 'BN',
  operatingDays: 127,
  dayOffset: 0,
  arrMin,
  depMin,
});

describe('directionOf', () => {
  it('compares origin and terminus km', () => {
    expect(directionOf(call('SE1', 'HNO', 'SGO', 0), kmOf)).toBe('south');
    expect(directionOf(call('SE2', 'SGO', 'HNO', 0), kmOf)).toBe('north');
    // The km wins over the number.
    expect(directionOf(call('X2', 'HUE', 'DNA', 0), kmOf)).toBe('south');
  });
  it('falls back to odd (south) / even (north) train numbers', () => {
    expect(directionOf(call('SE3', 'AAA', 'SGO', 0), kmOf)).toBe('south');
    expect(directionOf(call('SE4', 'AAA', 'HNO', 0), kmOf)).toBe('north');
    expect(directionOf(call('NA2', 'HUE', 'HUE', 0), kmOf)).toBe('north');
    expect(directionOf(call('XX', 'AAA', 'BBB', 0), kmOf)).toBe('south');
  });
});

const on = (lineId: string, c: StationCall): StationCall => ({ ...c, lineId });
const LINE_IDS = ['BN', 'LC', 'HP', 'PT', 'QN'];

describe('groupCalls', () => {
  it('splits main line calls by direction, keeps order and flags trains ending here', () => {
    const calls = [
      call('SE1', 'HNO', 'SGO', 600),
      call('SE2', 'SGO', 'HNO', 700),
      call('HĐ2', 'HNO', 'HUE', null, 800),
      call('SE3', 'HNO', 'SGO', 900),
    ];
    const g = groupCalls(calls, 'HUE', kmOf, LINE_IDS);
    expect(g.main?.south.map((r) => r.trainCode)).toEqual(['SE1', 'HĐ2', 'SE3']);
    expect(g.main?.north.map((r) => r.trainCode)).toEqual(['SE2']);
    expect(g.main?.south[1]).toMatchObject({ terminates: true, timeMin: 800 });
    expect(g.main?.south[0]).toMatchObject({ terminates: false, timeMin: 600 });
    expect(g.others).toEqual([]);
  });
  it('prefers the departure, or the arrival for a train ending here', () => {
    const g = groupCalls(
      [call('SE1', 'HNO', 'SGO', 610, 600), call('SE5', 'HNO', 'SGO', null, null), call('HĐ4', 'HNO', 'HUE', 900, 880)],
      'HUE',
      kmOf,
      LINE_IDS,
    );
    expect(g.main?.south.map((r) => r.timeMin)).toEqual([610, null, 880]);
  });

  it('groups calls on another line by terminus, trains ending here last', () => {
    const calls = [
      on('LC', call('SP4', 'LCA', 'HNO', null, 300)),
      on('LC', call('SP7', 'HNO', 'LCA', 400)),
      on('LC', call('SP3', 'HNO', 'LCA', 1300)),
    ];
    const g = groupCalls(calls, 'HNO', kmOf, LINE_IDS);
    expect(g.main).toBeNull();
    expect(g.others.map((o) => [o.terminusCode, o.rows.map((r) => r.trainCode)])).toEqual([
      ['LCA', ['SP7', 'SP3']],
      [null, ['SP4']],
    ]);
    expect(g.others[1]!.rows[0]).toMatchObject({ terminates: true, timeMin: 300 });
  });

  it('gives both kinds at a station on several lines, the others in line order', () => {
    const calls = [
      on('HP', call('HP1', 'HNO', 'HPH', 360)),
      call('SE7', 'HNO', 'SGO', 370),
      on('LC', call('SP7', 'HNO', 'LCA', 400)),
      call('SE2', 'SGO', 'HNO', null, 500),
    ];
    const g = groupCalls(calls, 'HNO', kmOf, LINE_IDS);
    expect(g.main?.south.map((r) => r.trainCode)).toEqual(['SE7']);
    expect(g.main?.north.map((r) => r.trainCode)).toEqual(['SE2']);
    expect(g.others.map((o) => o.terminusCode)).toEqual(['LCA', 'HPH']);
  });

  it('puts trains of two lines to the same terminus together, by time', () => {
    const calls = [on('QN', call('SE29', 'QNH', 'SGO', 100)), on('PT', call('SPT1', 'PTH', 'SGO', 200)), on('QN', call('X', 'QNH', 'SGO', 300))];
    const g = groupCalls(calls, 'BHO', kmOf, LINE_IDS);
    expect(g.others.map((o) => [o.terminusCode, o.rows.map((r) => r.trainCode)])).toEqual([['SGO', ['SE29', 'SPT1', 'X']]]);
  });

  it('takes calls from an old server, without a line, as main line calls', () => {
    const { lineId: _l, operatingDays: _d, ...old } = call('SE1', 'HNO', 'SGO', 600);
    expect(groupCalls([old as StationCall], 'HUE', kmOf, ['BN']).main?.south).toHaveLength(1);
  });
});

describe('stationDays', () => {
  const FRI_SUN = 0b1010000;
  const days = (operatingDays: number, dayOffset = 0) => ({ operatingDays, dayOffset });
  it('is null for a daily train', () => {
    expect(stationDays(days(127), 'vi')).toBeNull();
    expect(stationDays({ operatingDays: undefined as unknown as number, dayOffset: 0 }, 'vi')).toBeNull();
  });
  it('names the days from Monday', () => {
    expect(stationDays(days(FRI_SUN), 'vi')).toBe('Thứ Sáu, Chủ Nhật');
    expect(stationDays(days(FRI_SUN), 'en')).toBe('Friday, Sunday');
    expect(stationDays(days(1), 'vi')).toBe('Thứ Hai');
  });
  it('gives the days at the station, not at the origin, for a train that arrives the next day', () => {
    expect(stationDays(days(1, 1), 'vi')).toBe('Thứ Ba');
    expect(stationDays(days(FRI_SUN, 1), 'vi')).toBe('Thứ Hai, Thứ Bảy');
  });
});

describe('trainDays', () => {
  const stop = (stationCode: string, dayOffset: number): Stop => ({ stationCode, seq: 0, dayOffset, arrMin: 0, depMin: 0, km: 0 });
  const stops = [stop('HNO', 0), stop('YBA', 1), stop('LCA', 1)];
  it('is null for a daily train, so the page shows no line', () => {
    expect(trainDays({ operatingDays: 127, stops }, 'vi')).toBeNull();
  });
  it('gives the days it leaves its origin', () => {
    expect(trainDays({ operatingDays: 1, stops }, 'vi')).toBe('Thứ Hai');
  });
  it('gives the days at the boarding stop of the segment shown', () => {
    expect(trainDays({ operatingDays: 1, stops }, 'vi', 'YBA', 'LCA')).toBe('Thứ Ba');
    expect(trainDays({ operatingDays: 1, stops }, 'en', 'HNO', 'LCA')).toBe('Monday');
    // Not a segment of this train: the page shows the whole train.
    expect(trainDays({ operatingDays: 1, stops }, 'vi', 'LCA', 'HNO')).toBe('Thứ Hai');
  });
});

describe('locatorFraction', () => {
  it('is km over the line length, clamped', () => {
    expect(locatorFraction(688, 1726)).toBeCloseTo(0.3986, 3);
    expect(locatorFraction(0, 1726)).toBe(0);
    expect(locatorFraction(2000, 1726)).toBe(1);
    expect(locatorFraction(-5, 1726)).toBe(0);
  });
  it('is 0 when unknown', () => {
    expect(locatorFraction(undefined, 1726)).toBe(0);
    expect(locatorFraction(10, 0)).toBe(0);
  });
});
