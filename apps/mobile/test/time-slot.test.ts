import { describe, expect, it } from 'vitest';
import { timeSlotWidth } from '../src/lib/time-slot';

describe('timeSlotWidth', () => {
  it('is about 3.2 em', () => expect(timeSlotWidth(17, 1)).toBe(Math.ceil(17 * 3.2)));
  it('grows with font scale', () => expect(timeSlotWidth(17, 1.3)).toBe(Math.ceil(17 * 1.3 * 3.2)));
  it('stops at the max multiplier', () => expect(timeSlotWidth(28, 2, { maxScale: 1.3 })).toBe(Math.ceil(28 * 1.3 * 3.2)));
  it('never shrinks below scale 1', () => expect(timeSlotWidth(16, 0.85)).toBe(timeSlotWidth(16, 1)));
  it('reserves the tilde gutter', () => expect(timeSlotWidth(16, 1, { tilde: true })).toBe(Math.ceil(16 * 3.8)));
});
