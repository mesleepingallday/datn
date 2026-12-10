import { describe, expect, it } from 'vitest';
import { geoAtKm, kmLabel, sectionAt, trackFromStations, type LinePoint, type NetworkStation } from '../src/index';
import { liveLine } from './fixtures';

const station = (code: string): NetworkStation => {
  const found = liveLine.find((s) => s.code === code);
  if (!found) throw new Error(`no fixture station ${code}`);
  return found;
};

describe('kmLabel', () => {
  it('writes whole km and metres', () => {
    expect(kmLabel(765.2)).toBe('Km 765+200');
    expect(kmLabel(12.0456)).toBe('Km 12+046');
  });

  it('carries metres that round up into the next km', () => {
    expect(kmLabel(765.9996)).toBe('Km 766+000');
  });

  it('clamps negative km to zero', () => {
    expect(kmLabel(-0.3)).toBe('Km 0+000');
  });
});

describe('trackFromStations', () => {
  it('turns stations into track points in km order', () => {
    expect(trackFromStations([station('HUE'), station('SGO'), station('HNO')])).toEqual([
      { lat: 21.02417, lng: 105.84083, km: 0 },
      { lat: 16.4565, lng: 107.578, km: 688 },
      { lat: 10.78121, lng: 106.6772, km: 1726 },
    ]);
  });
});

describe('geoAtKm', () => {
  // lat = (km / 10)²: every segment has its own slope, so interpolating on the wrong one shows.
  const track: LinePoint[] = [0, 10, 20, 30, 40, 50].map((km) => ({ km, lat: (km / 10) ** 2, lng: 100 + km / 10 }));

  const expectGeo = (got: { lat: number; lng: number }, lat: number, lng: number) => {
    expect(got.lat).toBeCloseTo(lat, 9);
    expect(got.lng).toBeCloseTo(lng, 9);
  };

  it('interpolates linearly inside the segment that holds km', () => {
    expectGeo(geoAtKm(track, 3), 0.3, 100.3);
    expectGeo(geoAtKm(track, 25), 6.5, 102.5);
    expectGeo(geoAtKm(track, 41), 16.9, 104.1);
  });

  it('returns a track point exactly at its km', () => {
    expectGeo(geoAtKm(track, 20), 4, 102);
    expectGeo(geoAtKm(track, 50), 25, 105);
  });

  it('clamps to the ends of the track', () => {
    expectGeo(geoAtKm(track, -5), 0, 100);
    expectGeo(geoAtKm(track, 60), 25, 105);
  });

  it('handles a one-point track and two points at the same km', () => {
    expectGeo(geoAtKm([{ lat: 16, lng: 108, km: 791 }], 0), 16, 108);
    const repeated: LinePoint[] = [
      { km: 0, lat: 1, lng: 100 },
      { km: 10, lat: 2, lng: 100 },
      { km: 10, lat: 3, lng: 100 },
      { km: 20, lat: 4, lng: 100 },
    ];
    expect(Number.isFinite(geoAtKm(repeated, 10).lat)).toBe(true);
    expectGeo(geoAtKm(repeated, 15), 3.5, 100);
  });

  it('rejects an empty track', () => {
    expect(() => geoAtKm([], 1)).toThrow(RangeError);
  });
});

describe('sectionAt', () => {
  const codes = (km: number) => {
    const { prev, next } = sectionAt(liveLine, km);
    return [prev.code, next.code];
  };

  it('finds the stations either side of a km between them', () => {
    expect(codes(765.2)).toEqual(['HUE', 'DNA']);
  });

  it('treats a station km as the start of the section after it', () => {
    expect(codes(791)).toEqual(['DNA', 'QNG']);
    expect(codes(0)).toEqual(['HNO', 'VIN']);
  });

  it('keeps the last section at and beyond the ends of the line', () => {
    expect(codes(1726)).toEqual(['NTR', 'SGO']);
    expect(codes(1800)).toEqual(['NTR', 'SGO']);
    expect(codes(-5)).toEqual(['HNO', 'VIN']);
  });

  it('returns the station itself on a one-station line', () => {
    const hue = station('HUE');
    expect(sectionAt([hue], 700)).toEqual({ prev: hue, next: hue });
  });

  it('rejects an empty line', () => {
    expect(() => sectionAt([], 1)).toThrow(RangeError);
  });
});
