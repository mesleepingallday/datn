import type { Train } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { implausibility } from '../src/ingest/plausibility';

/** A train over `codes` that leaves at 00:00, 100 km between stops, and arrives after `minutes`. */
function train(codes: string[], minutes: number, code = 'SE1'): Train {
  const last = codes.length - 1;
  return {
    code,
    nameVi: code,
    nameEn: code,
    lineId: 'BN',
    operatingDays: 127,
    stops: codes.map((stationCode, i) => {
      const at = Math.round((minutes * i) / last);
      return {
        stationCode,
        seq: i + 1,
        dayOffset: Math.floor(at / 1440),
        arrMin: i === last ? at % 1440 : null,
        depMin: i === last ? null : at % 1440,
        km: i * 100,
      };
    }),
  };
}

const route = ['A', 'B', 'C', 'D', 'E', 'F'];
const current = [train(route, 600)];

describe('implausibility', () => {
  it('accepts an average speed of 20 to 120 km/h, also with no timetable to compare with', () => {
    // 500 km: 25 hours is 20 km/h, 250 minutes is 120 km/h.
    expect(implausibility([], [train(route, 1500)])).toBeNull();
    expect(implausibility([], [train(route, 250)])).toBeNull();
    expect(implausibility([], [train(route, 1501)])).toBe('SE1 speed');
    expect(implausibility([], [train(route, 249)])).toBe('SE1 speed');
    expect(implausibility([], [train(route, 0)])).toBe('SE1 speed');
  });

  it('refuses a known train with another origin or terminus', () => {
    expect(implausibility(current, [train(['B', 'C', 'D', 'E', 'F'], 480)])).toBe('SE1 origin changed');
    expect(implausibility(current, [train(['A', 'B', 'C', 'D', 'E'], 480)])).toBe('SE1 terminus changed');
  });

  it('refuses a known train that keeps fewer than half of its stops', () => {
    expect(implausibility(current, [train(['A', 'C', 'F'], 600)])).toBeNull();
    expect(implausibility(current, [train(['A', 'F'], 600)])).toBe('SE1 too few stops');
  });

  it('refuses two stops in a row at the same time, the day counted', () => {
    const stuck = train(route, 600);
    stuck.stops[2]!.depMin = stuck.stops[1]!.depMin;
    expect(implausibility([], [stuck])).toBe('SE1 no time between B and C');
    // The same clock time a day later is not the same time: 600 km in 24 hours.
    const nextDay = train(['A', 'B'], 1440);
    nextDay.stops[1]!.km = 600;
    expect(implausibility([], [nextDay])).toBe('SE1 leg A to B too long');
  });

  it('refuses a leg of more than 10 hours', () => {
    const slow = (minutes: number) => {
      const t = train(['A', 'B'], minutes);
      t.stops[1]!.km = 600;
      return implausibility([], [t]);
    };
    expect(slow(600)).toBeNull();
    expect(slow(601)).toBe('SE1 leg A to B too long');
  });

  it('refuses a train that does not leave its origin on day 0', () => {
    const late = train(route, 600);
    for (const s of late.stops) s.dayOffset += 1;
    expect(implausibility([], [late])).toBe('SE1 origin day');
  });

  it('only checks a new train for what needs no earlier timetable', () => {
    expect(implausibility(current, [train(['X', 'Y'], 60, 'SE3')])).toBeNull();
  });
});
