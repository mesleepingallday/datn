import { describe, expect, it } from 'vitest';
import { buildGraph, type AnchorStation, type OsmElement } from '../src/osm-track';
import { buildLineTrack, findReversals, joinMainLine, straightTrack } from '../src/line-tracks';

// A straight west-east line (0..10, about 1.1 km a step), and a branch from node 5 to the north-west.
const node = (id: number, lat: number, lon: number): OsmElement => ({ type: 'node', id, lat, lon });
const elements: OsmElement[] = [
  ...Array.from({ length: 11 }, (_, i) => node(i, 10, 105 + i * 0.01)),
  node(20, 10.005, 105.04),
  node(21, 10.01, 105.03),
  { type: 'way', id: 1, nodes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { type: 'way', id: 2, nodes: [5, 20, 21] },
];
const graph = buildGraph(elements);
const A: AnchorStation = { code: 'A', lat: 10, lng: 105, km: 0 };
const C: AnchorStation = { code: 'C', lat: 10, lng: 105.1, km: 11 };
const J: AnchorStation = { code: 'J', lat: 10, lng: 105.06, km: 0 };
const T: AnchorStation = { code: 'T', lat: 10.01, lng: 105.03, km: 0 };

describe('findReversals', () => {
  it('finds none on a straight line or a right-angle bend', () => {
    expect(findReversals([{ lat: 10, lng: 105 }, { lat: 10, lng: 105.01 }, { lat: 10.01, lng: 105.01 }])).toEqual([]);
  });
  it('finds a line that goes back on itself, once', () => {
    const r = findReversals([105, 105.01, 105.012, 105.01, 105].map((lng) => ({ lat: 10, lng })));
    expect(r).toHaveLength(1);
    expect(r[0]!.lng).toBe(105.012);
    expect(r[0]!.degrees).toBeCloseTo(180, 3);
  });
  it('sees a reversal made of vertices less than 50 m apart', () => {
    const out = [105, 105.0001, 105.0002, 105.0003, 105.0004, 105.0005, 105.0006];
    const pts = [...out, ...out.slice(0, -1).reverse()].map((lng, i) => ({ lat: 10 + (i > 6 ? 0.00002 : 0), lng }));
    expect(findReversals(pts)).toHaveLength(1);
  });
});

describe('buildLineTrack', () => {
  it('builds a calibrated track that passes', () => {
    const t = buildLineTrack(graph, [A, C]);
    expect(t.errors).toEqual([]);
    expect(t.points.map((p) => p.km)).toEqual([0, 11]);
  });
  // T -> J (one step past the junction) -> C at the east is fine; back to A at the west turns round at J.
  const viaJ = [T, { ...J, km: 4.5 }, { ...A, km: 11 }];
  it('fails a line that doubles back at a station', () => {
    expect(buildLineTrack(graph, viaJ).errors).toContainEqual(expect.stringMatching(/turns back .* near J/));
  });
  it('passes by a station whose nearest track is a dead-end siding', () => {
    const withSiding = buildGraph([...elements, node(30, 10.0005, 105.054), { type: 'way', id: 3, nodes: [5, 30] }]);
    const S: AnchorStation = { code: 'S', lat: 10.0005, lng: 105.054, km: 5.5 };
    const t = buildLineTrack(withSiding, [A, S, C]);
    expect(t.errors).toEqual([]);
    expect(t.points).toEqual([
      { lat: 10, lng: 105, km: 0 },
      { lat: 10, lng: 105.05, km: 5.5 },
      { lat: 10, lng: 105.1, km: 11 },
    ]);
  });
  it('accepts a known reversal', () => {
    const t = buildLineTrack(graph, viaJ, ['J']);
    expect(t.errors).toEqual([]);
    expect(t.reversals.map((r) => r.near)).toEqual(['J']);
  });
});

describe('joinMainLine', () => {
  it('keeps the branch up to the junction and shifts the main line after it', () => {
    const p = (km: number, lng = 105): { lat: number; lng: number; km: number } => ({ lat: 10, lng, km });
    const branch = [p(0), p(4, 106), p(10, 107), p(15, 108)];
    const main = [p(0, 101), p(100, 107), p(103, 109), p(120, 110)];
    expect(joinMainLine(branch, 10, main, 100)).toEqual([p(0), p(4, 106), p(10, 107), p(13, 109), p(30, 110)]);
  });
});

it('straightTrack goes from station to station', () => {
  expect(straightTrack([A, C])).toEqual([
    { lat: 10, lng: 105, km: 0 },
    { lat: 10, lng: 105.1, km: 11 },
  ]);
});
