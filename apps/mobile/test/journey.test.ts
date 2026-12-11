import { describe, expect, it } from 'vitest';
import { dayDelta, journeyTags, rowSentence } from '../src/lib/journey';

const j = (dep: string, arr: string, durationMin: number) => ({ departLocal: dep, arriveLocal: arr, durationMin });

describe('dayDelta', () => {
  it('is 0 on the same day', () => expect(dayDelta(j('2026-12-12 06:00', '2026-12-12 20:00', 840))).toBe(0));
  it('counts the next day', () => expect(dayDelta(j('2026-12-12 19:20', '2026-12-13 07:45', 745))).toBe(1));
  it('counts two days', () => expect(dayDelta(j('2026-12-12 19:20', '2026-12-14 04:00', 1960))).toBe(2));
  it('crosses a year end', () => expect(dayDelta(j('2026-12-31 22:00', '2027-01-01 05:00', 420))).toBe(1));
});

describe('journeyTags', () => {
  it('gives no Fastest to a single journey', () => {
    expect(journeyTags([j('2026-12-12 06:00', '2026-12-12 20:00', 840)])).toEqual([[]]);
  });
  it('marks the minimum duration, ties included', () => {
    const tags = journeyTags([
      j('2026-12-12 06:00', '2026-12-12 16:00', 600),
      j('2026-12-12 08:00', '2026-12-12 20:00', 720),
      j('2026-12-12 09:00', '2026-12-12 19:00', 600),
    ]);
    expect(tags).toEqual([['fastest'], [], ['fastest']]);
  });
  it('marks Overnight when arriving on a later date', () => {
    const tags = journeyTags([j('2026-12-12 19:20', '2026-12-13 07:45', 745), j('2026-12-12 06:00', '2026-12-12 20:00', 840)]);
    expect(tags).toEqual([['fastest', 'overnight'], []]);
  });
  it('handles an empty list', () => expect(journeyTags([])).toEqual([]));
});

describe('rowSentence', () => {
  it('ends each part with a full stop and skips empty ones', () => {
    expect(rowSentence(['SE3, Hà Nội to Đà Nẵng', ' ', 'Fastest.'])).toBe('SE3, Hà Nội to Đà Nẵng. Fastest.');
  });
});
