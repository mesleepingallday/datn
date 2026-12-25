import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cumulative, distanceToPolyline, haversine, type LinePoint } from '../src/osm-track';
import { findReversals } from '../src/line-tracks';

const read = <T>(file: string): T =>
  JSON.parse(readFileSync(new URL(`../../../data/curated/${file}`, import.meta.url), 'utf8')) as T;
const { lines } = read<{ lines: { id: string; stations: { code: string; km: number }[] }[] }>('lines.json');
const stations = new Map(read<{ code: string; lat: number; lng: number }[]>('stations.json').map((s) => [s.code, s]));
const tracks = read<{ lines: Record<string, { method: string; points: LinePoint[] }> }>('line-tracks.json').lines;
const indexAt = (points: LinePoint[], km: number): number => points.findIndex((p) => p.km === km);

describe('line-tracks.json', () => {
  it('has the track of every line', () => {
    expect(Object.keys(tracks)).toEqual(lines.map((l) => l.id));
  });

  it.each(lines)('$id follows the railway past its stations', ({ id, stations: calls }) => {
    const { method, points } = tracks[id]!;
    expect(method).toBe('osm');
    expect(points[0]!.km).toBe(0);
    expect(points.at(-1)!.km).toBe(calls.at(-1)!.km);
    for (let i = 1; i < points.length; i++) expect(points[i]!.km).toBeGreaterThan(points[i - 1]!.km);
    for (const c of calls) {
      const s = stations.get(c.code)!;
      expect(distanceToPolyline(s, points), c.code).toBeLessThan(400);
      expect(haversine(s, points[indexAt(points, c.km)]!), c.code).toBeLessThan(400);
    }
  });

  it('turns back only at Đà Nẵng', () => {
    const turns = Object.entries(tracks).flatMap(([id, t]) => findReversals(t.points).map((r) => ({ id, r })));
    expect(turns.map((t) => t.id)).toEqual(['BN']);
    expect(haversine(turns[0]!.r, stations.get('DNA')!)).toBeLessThan(1000);
  });

  it('keeps the main line within 15 % a segment and 3 % in all, but for Giáp Bát', () => {
    const { points } = tracks.BN!;
    const s = cumulative(points);
    const calls = lines.find((l) => l.id === 'BN')!.stations;
    // Giáp Bát is 5.1 km down the track; the timetable has it at km 4.
    const off = calls.slice(1).filter((c, i) => {
      const from = calls[i]!.km;
      const pathKm = (s[indexAt(points, c.km)]! - s[indexAt(points, from)]!) / 1000;
      return Math.abs(pathKm / (c.km - from) - 1) > 0.15;
    });
    expect(off.map((c) => c.code)).toEqual(['GBA']);
    expect(Math.abs(s.at(-1)! / 1000 / 1726 - 1)).toBeLessThan(0.03);
  });

  it.each([
    ['PT', 10, 1551],
    ['QN', 10, 1096],
  ])('%s goes on along the main line after its junction', (id, junctionKm, mainKm) => {
    const place = (p: LinePoint): string => `${p.lat},${p.lng}`;
    expect(tracks[id]!.points.filter((p) => p.km > junctionKm).map(place)).toEqual(
      tracks.BN!.points.filter((p) => p.km > mainKm).map(place),
    );
  });
});
