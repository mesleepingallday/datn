import { describe, expect, it } from 'vitest';
import { timetableDateOf } from '../../src/lib/map/timetable-date';

const lines = [
  { id: 'BN', timetableDate: '2026-12-23' },
  { id: 'HP', timetableDate: '2026-12-09' },
  { id: 'LC', timetableDate: null },
];

describe('timetableDateOf', () => {
  it('is the date of the chosen line, or none when it is not known', () => {
    expect(timetableDateOf(lines, 'BN')).toBe('2026-12-23');
    expect(timetableDateOf(lines, 'LC')).toBeNull();
  });
  it('is the oldest known date for every line', () => {
    expect(timetableDateOf(lines, null)).toBe('2026-12-09');
  });
  it('is none before the network is there, and when no line has a date', () => {
    expect(timetableDateOf([], null)).toBeNull();
    expect(timetableDateOf([], 'BN')).toBeNull();
    expect(timetableDateOf([lines[2]!], null)).toBeNull();
  });
});
