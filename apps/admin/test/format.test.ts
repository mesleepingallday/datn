import { describe, expect, it } from 'vitest';
import { ago, dateTime } from '../src/lib/format';

const NOW = new Date('2026-12-24T03:00:00Z');
const S = 1000;
const MIN = 60 * S;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('ago', () => {
  it.each([
    [0, 'vừa xong'],
    [MIN - 1, 'vừa xong'],
    [MIN, '1 phút trước'],
    [14 * MIN + 59 * S, '14 phút trước'],
    [HOUR - 1, '59 phút trước'],
    [HOUR, '1 giờ trước'],
    [DAY - 1, '23 giờ trước'],
    [DAY, '1 ngày trước'],
    [7 * DAY - 1, '6 ngày trước'],
    [7 * DAY, '17/12/2026'],
    // The clocks of the browser and the server may differ a little.
    [-MIN, 'vừa xong'],
    [-DAY, '25/12/2026'],
  ])('%i ms ago is %s', (ms, text) => {
    expect(ago(new Date(NOW.getTime() - ms).toISOString(), NOW)).toBe(text);
  });

  it('gives the date of Vietnam, not of UTC', () => {
    expect(ago('2026-11-30T17:00:00Z', NOW)).toBe('01/12/2026');
    expect(ago('2026-11-30T16:59:59Z', NOW)).toBe('30/11/2026');
  });
});

describe('dateTime', () => {
  it('is the time and date of Vietnam', () => {
    expect(dateTime('2026-12-24T02:12:00Z')).toBe('09:12 24/12/2026');
  });
  it('is the next day from 17:00 UTC', () => {
    expect(dateTime('2026-12-31T16:59:59Z')).toBe('23:59 31/12/2026');
    expect(dateTime('2026-12-31T17:00:00Z')).toBe('00:00 01/01/2027');
  });
});
