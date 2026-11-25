import { describe, expect, it } from 'vitest';
import { addDays, formatVnLocal, isOperating, isValidLocalDate, toInstant, vnToday } from '../src/index';

describe('isValidLocalDate', () => {
  it('accepts real calendar dates, including leap days', () => {
    expect(isValidLocalDate('2026-12-01')).toBe(true);
    expect(isValidLocalDate('2028-02-29')).toBe(true);
  });

  it('rejects impossible or malformed dates', () => {
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('2026-13-01')).toBe(false);
    expect(isValidLocalDate('2027-02-29')).toBe(false);
    expect(isValidLocalDate('2026-1-1')).toBe(false);
    expect(isValidLocalDate('')).toBe(false);
  });
});

describe('addDays', () => {
  it('rolls over a year boundary', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('toInstant', () => {
  it('maps day_offset + minutes on the service date to a UTC instant', () => {
    // 02-Dec 04:30 VN
    expect(toInstant('2026-12-01', 1, 4 * 60 + 30).toISOString()).toBe('2026-12-01T21:30:00.000Z');
  });

  it('puts VN local midnight on the previous UTC day', () => {
    expect(toInstant('2026-12-01', 0, 0).toISOString()).toBe('2026-11-30T17:00:00.000Z');
  });
});

describe('vnToday', () => {
  it('returns the VN calendar date, which is ahead of UTC in the evening', () => {
    expect(vnToday(new Date('2026-12-01T18:00:00Z'))).toBe('2026-12-02');
  });
});

describe('isOperating', () => {
  it('treats 127 as daily', () => {
    expect(isOperating(127, '2026-12-06')).toBe(true);
  });

  it('excludes Sunday from a Mon-Fri mask', () => {
    // Mon–Fri only; 06-Dec-2026 is a Sunday
    expect(isOperating(0b0011111, '2026-12-06')).toBe(false);
  });
});

describe('formatVnLocal', () => {
  it('formats an instant as VN wall-clock time', () => {
    expect(formatVnLocal(new Date('2026-12-01T05:00:00Z'))).toBe('2026-12-01 12:00');
  });

  it('rolls into the next VN day after 17:00Z', () => {
    expect(formatVnLocal(new Date('2026-11-30T19:01:00Z'))).toBe('2026-12-01 02:01');
  });

  it('round-trips toInstant', () => {
    expect(formatVnLocal(toInstant('2026-12-31', 1, 23 * 60 + 59))).toBe('2027-01-01 23:59');
  });
});
