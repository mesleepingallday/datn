import { describe, expect, it } from 'vitest';
import { WEEKDAY_EN as BOARD_EN } from '../src/lib/board';
import { addDays, stripDays, WEEKDAY_EN, weekdayIndex } from '../src/lib/dates';

describe('dates', () => {
  it('board re-exports the tables', () => expect(BOARD_EN).toBe(WEEKDAY_EN));
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('weekday of a date', () => expect(weekdayIndex('2026-12-02')).toBe(3));
  it('strip of 14 two-line days', () => {
    const vi = stripDays('2026-12-11', 'vi');
    expect(vi).toHaveLength(14);
    expect(vi[0]).toEqual({ date: '2026-12-11', weekday: 'T6', dayMonth: '11/12', label: 'Thứ Sáu, 11/12/2026' });
    expect(vi[2]!.weekday).toBe('CN');
    expect(vi[13]!.date).toBe('2026-12-24');
    const en = stripDays('2026-12-11', 'en', 3);
    expect(en.map((d) => d.weekday)).toEqual(['Fri', 'Sat', 'Sun']);
    expect(en[0]!.label).toBe('Friday, 11/12/2026');
  });
});
