import { describe, expect, it } from 'vitest';
import { atLeast, breakpointFor, EXPANDED_MIN_WIDTH, MEDIUM_MIN_WIDTH } from '../src/lib/breakpoints';

describe('breakpointFor', () => {
  it('compact below 768', () => {
    expect(breakpointFor(0)).toBe('compact');
    expect(breakpointFor(390)).toBe('compact');
    expect(breakpointFor(767)).toBe('compact');
    expect(breakpointFor(767.5)).toBe('compact');
  });
  it('medium from 768 to 1023', () => {
    expect(breakpointFor(MEDIUM_MIN_WIDTH)).toBe('medium');
    expect(breakpointFor(800)).toBe('medium');
    expect(breakpointFor(1023)).toBe('medium');
  });
  it('expanded from 1024', () => {
    expect(breakpointFor(EXPANDED_MIN_WIDTH)).toBe('expanded');
    expect(breakpointFor(1280)).toBe('expanded');
    expect(breakpointFor(3840)).toBe('expanded');
  });
  it('unusable widths count as compact', () => {
    expect(breakpointFor(Number.NaN)).toBe('compact');
    expect(breakpointFor(-1)).toBe('compact');
  });
});

describe('atLeast', () => {
  it('orders compact < medium < expanded', () => {
    expect(atLeast('compact', 'compact')).toBe(true);
    expect(atLeast('compact', 'medium')).toBe(false);
    expect(atLeast('medium', 'medium')).toBe(true);
    expect(atLeast('medium', 'expanded')).toBe(false);
    expect(atLeast('expanded', 'medium')).toBe(true);
    expect(atLeast('expanded', 'compact')).toBe(true);
  });
});
