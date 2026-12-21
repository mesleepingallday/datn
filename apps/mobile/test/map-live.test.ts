import { describe, expect, it } from 'vitest';
import { palettes } from '../src/design/tokens';
import { incidentFill, toneFill, trackCoordinates } from '../src/lib/map-live';

const p = palettes.light;

describe('toneFill', () => {
  it('resolves each status tone to a palette colour', () => {
    expect(toneFill('ok', p)).toBe(p.go);
    expect(toneFill('warn', p)).toBe(p.warn);
    expect(toneFill('danger', p)).toBe(p.danger);
    expect(toneFill('muted', p)).toBe(p.ink2);
  });
});

describe('incidentFill', () => {
  it('is the danger colour', () => expect(incidentFill(p)).toBe(p.danger));
});

describe('trackCoordinates', () => {
  const line = [
    { lat: 1, lng: 2 },
    { lat: 3, lng: 4 },
  ];
  it('uses the OSM track when it has a line', () => {
    expect(trackCoordinates([[10, 20], [11, 21]], line)).toEqual([[10, 20], [11, 21]]);
  });
  it('falls back to the station line when the track is absent or too short', () => {
    expect(trackCoordinates(undefined, line)).toEqual([[2, 1], [4, 3]]);
    expect(trackCoordinates([[1, 1]], line)).toEqual([[2, 1], [4, 3]]);
  });
});
