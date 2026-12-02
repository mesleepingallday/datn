import { describe, expect, it } from 'vitest';
import { formatBoardClock, formatBoardDate, scrambleFrame } from '../src/lib/board';

describe('board helpers', () => {
  const d = new Date(2026, 11, 2, 7, 5); // Wed 2 Dec 2026
  it('formats clock', () => expect(formatBoardClock(d)).toBe('07:05'));
  it('formats date per language', () => {
    expect(formatBoardDate(d, 'vi')).toBe('Thứ Tư, 02/12');
    expect(formatBoardDate(d, 'en')).toBe('Wed, 02/12');
  });
  it('scramble keeps spaces and length, settles at 1', () => {
    const s = 'Ga Huế có tàu';
    const f = scrambleFrame(s, 0, () => 0);
    expect(Array.from(f)).toHaveLength(Array.from(s).length);
    expect(f[2]).toBe(' ');
    expect(scrambleFrame(s, 1)).toBe(s);
    expect(scrambleFrame(s, 0.5, () => 0).startsWith('Ga Hu')).toBe(true);
  });
});
