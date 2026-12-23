import type { StationCall } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { directionOf, groupCalls, locatorFraction } from '../src/lib/station-calls';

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

describe('groupCalls', () => {
  it('splits by direction, keeps order and flags trains ending here', () => {
    const calls = [
      call('SE1', 'HNO', 'SGO', 600),
      call('SE2', 'SGO', 'HNO', 700),
      call('HD1', 'HNO', 'HUE', null, 800),
      call('SE3', 'HNO', 'SGO', 900),
    ];
    const g = groupCalls(calls, 'HUE', kmOf);
    expect(g.south.map((r) => r.trainCode)).toEqual(['SE1', 'HD1', 'SE3']);
    expect(g.north.map((r) => r.trainCode)).toEqual(['SE2']);
    expect(g.south[1]!.terminates).toBe(true);
    expect(g.south[1]!.timeMin).toBe(800);
    expect(g.south[0]!.terminates).toBe(false);
    expect(g.south[0]!.timeMin).toBe(600);
  });
  it('prefers the departure, or the arrival for a train ending here', () => {
    const g = groupCalls(
      [call('SE1', 'HNO', 'SGO', 610, 600), call('SE5', 'HNO', 'SGO', null, null), call('HD3', 'HNO', 'HUE', 900, 880)],
      'HUE',
      kmOf,
    );
    expect(g.south.map((r) => r.timeMin)).toEqual([610, null, 880]);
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
