import { describe, expect, it } from 'vitest';
import { kmAtTime, positionAt, type LinePoint, type Moving } from '../src/index';
import { vn } from './fixtures';

const asOf = vn('2026-12-11 08:00');
const to = (km: number, toKm: number, at: string): Moving => ({ km, motion: { toKm, toAt: vn(`2026-12-11 ${at}`).toISOString() } });
const track: LinePoint[] = [
  { km: 0, lat: 20, lng: 100 },
  { km: 100, lat: 10, lng: 110 },
];

describe('kmAtTime', () => {
  const south = to(10, 50, '08:40');

  it('is the reading up to the moment it was taken', () => {
    expect(kmAtTime(south, asOf, vn('2026-12-11 07:00'))).toBe(10);
    expect(kmAtTime(south, asOf, asOf)).toBe(10);
  });

  it('moves evenly to the target and waits there', () => {
    expect(kmAtTime(south, asOf, vn('2026-12-11 08:10'))).toBeCloseTo(20, 9);
    expect(kmAtTime(south, asOf, vn('2026-12-11 08:40'))).toBe(50);
    expect(kmAtTime(south, asOf, vn('2026-12-11 09:30'))).toBe(50);
  });

  it('works northbound', () => {
    expect(kmAtTime(to(50, 10, '08:40'), asOf, vn('2026-12-11 08:10'))).toBeCloseTo(40, 9);
  });

  it('stays without motion, and is at a target already due', () => {
    expect(kmAtTime({ km: 10, motion: null }, asOf, vn('2026-12-11 09:00'))).toBe(10);
    expect(kmAtTime(to(10, 50, '07:59'), asOf, vn('2026-12-11 08:01'))).toBe(50);
  });
});

describe('positionAt', () => {
  it('puts the km on the track', () => {
    const p = positionAt(to(10, 50, '08:40'), asOf, track, vn('2026-12-11 08:10'));
    expect(p.km).toBeCloseTo(20, 9);
    expect(p.lat).toBeCloseTo(18, 9);
    expect(p.lng).toBeCloseTo(102, 9);
  });
});
