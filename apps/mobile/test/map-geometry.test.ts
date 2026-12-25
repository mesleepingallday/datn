import { describe, expect, it } from 'vitest';
import { boundsFor, regionFor } from '../src/lib/map-geometry';

describe('regionFor', () => {
  it('defaults to Vietnam when empty', () => {
    expect(regionFor([])).toEqual({ latitude: 16.0, longitude: 107.0, latitudeDelta: 14, longitudeDelta: 8 });
  });
  it('centers on focus with 0.5 deltas', () => {
    expect(regionFor([{ lat: 10, lng: 100 }], { lat: 21, lng: 105.8 })).toEqual({
      latitude: 21,
      longitude: 105.8,
      latitudeDelta: 0.5,
      longitudeDelta: 0.5,
    });
  });
  it('pads the bounding box by 10%', () => {
    const r = regionFor([
      { lat: 10, lng: 100 },
      { lat: 20, lng: 110 },
    ]);
    expect(r.latitude).toBeCloseTo(15);
    expect(r.longitude).toBeCloseTo(105);
    expect(r.latitudeDelta).toBeCloseTo(11);
    expect(r.longitudeDelta).toBeCloseTo(11);
  });
  it('never returns a zero-size region for a single point', () => {
    const r = regionFor([{ lat: 10, lng: 106 }]);
    expect(r).toEqual({ latitude: 10, longitude: 106, latitudeDelta: 0.5, longitudeDelta: 0.5 });
  });
});

describe('boundsFor', () => {
  it('is [west, south, east, north] around the center', () => {
    expect(boundsFor({ latitude: 16, longitude: 108, latitudeDelta: 2, longitudeDelta: 4 })).toEqual([106, 15, 110, 17]);
  });
});
