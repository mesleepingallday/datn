import { describe, expect, it } from 'vitest';
import { locatorMarks, spanFraction } from '../src/lib/live-locator';

describe('spanFraction', () => {
  it('places a km between the two stations', () => {
    expect(spanFraction(700, 800, 725)).toBe(0.25);
    expect(spanFraction(700, 800, 700)).toBe(0);
    expect(spanFraction(700, 800, 800)).toBe(1);
  });
  it('clamps a km outside the span', () => {
    expect(spanFraction(700, 800, 650)).toBe(0);
    expect(spanFraction(700, 800, 900)).toBe(1);
  });
  it('works for northbound runs, where prev has the larger km', () => {
    expect(spanFraction(800, 700, 775)).toBe(0.25);
  });
  it('falls back to 0 for a zero-length span or non-finite input', () => {
    expect(spanFraction(700, 700, 700)).toBe(0);
    expect(spanFraction(700, 800, Number.NaN)).toBe(0);
    expect(spanFraction(Number.NaN, 800, 750)).toBe(0);
  });
});

describe('locatorMarks', () => {
  it('returns train and incident fractions', () => {
    expect(locatorMarks({ prevKm: 700, nextKm: 800, trainKm: 750, incidentKm: 780 })).toEqual({ train: 0.5, incident: 0.8 });
  });
  it('has no incident mark without an incident km', () => {
    expect(locatorMarks({ prevKm: 700, nextKm: 800, trainKm: 750 }).incident).toBeNull();
    expect(locatorMarks({ prevKm: 700, nextKm: 800, trainKm: 750, incidentKm: null }).incident).toBeNull();
  });
});
