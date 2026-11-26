import type { Stop } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { dayDiff, durationParts, formatDate, formatMinutes, splitLocal, stopTimes } from '../src/lib/format';

const stop = (p: Partial<Stop>): Stop => ({ stationCode: 'HNO', seq: 1, dayOffset: 0, arrMin: null, depMin: null, km: 0, ...p });

describe('format', () => {
  it('formatMinutes', () => {
    expect(formatMinutes(0)).toBe('00:00');
    expect(formatMinutes(270)).toBe('04:30');
    expect(formatMinutes(1439)).toBe('23:59');
    expect(formatMinutes(null)).toBe('—');
  });
  it('stopTimes', () => {
    expect(stopTimes(stop({ depMin: 1305 }))).toEqual({ arr: '—', dep: '21:45' });
    expect(stopTimes(stop({ arrMin: 270 }))).toEqual({ arr: '04:30', dep: '—' });
  });
  it('durationParts', () => {
    expect(durationParts(1865)).toEqual({ hours: 31, minutes: 5 });
  });
  it('splitLocal', () => {
    expect(splitLocal('2026-12-02 04:30')).toEqual({ date: '2026-12-02', time: '04:30' });
  });
  it('formatDate', () => {
    expect(formatDate('2026-12-02')).toBe('02/12/2026');
  });
  it('dayDiff', () => {
    expect(dayDiff('2026-12-01', '2026-12-03')).toBe(2);
    expect(dayDiff('2026-12-31', '2027-01-01')).toBe(1);
    expect(dayDiff('2026-12-01', '2026-12-01')).toBe(0);
  });
});
