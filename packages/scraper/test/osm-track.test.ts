import { describe, expect, it } from 'vitest';
import {
  buildGraph,
  buildPath,
  calibrateKm,
  cumulative,
  dijkstra,
  fetchOverpass,
  simplify,
  validateTrackQuality,
  type AnchorStation,
  type OsmElement,
} from '../src/osm-track';

// A main line of 11 nodes along lat 10, lng 105.00..105.10, plus a longer detour way 3 -> 100 -> 5.
const nodes: OsmElement[] = Array.from({ length: 11 }, (_, i) => ({
  type: 'node' as const,
  id: i,
  lat: 10,
  lon: 105 + i * 0.01,
}));
nodes.push({ type: 'node', id: 100, lat: 10.05, lon: 105.04 });
const elements: OsmElement[] = [
  ...nodes,
  { type: 'way', id: 1, nodes: [0, 1, 2, 3, 4] },
  { type: 'way', id: 2, nodes: [4, 5, 6, 7, 8, 9, 10] },
  { type: 'way', id: 3, nodes: [3, 100, 5] },
];

const stations: AnchorStation[] = [
  { code: 'A', lat: 10.0002, lng: 105.0, km: 0 },
  { code: 'B', lat: 10.0002, lng: 105.05, km: 5.5 },
  { code: 'C', lat: 10.0002, lng: 105.1, km: 11 },
];

describe('graph and dijkstra', () => {
  const g = buildGraph(elements);
  it('builds an undirected graph with metre weights', () => {
    expect(g.coords.size).toBe(12);
    const e = g.adj.get(0)?.[0];
    expect(e?.to).toBe(1);
    expect(e?.w).toBeGreaterThan(1090);
    expect(e?.w).toBeLessThan(1120);
    expect(g.adj.get(1)?.some((x) => x.to === 0)).toBe(true);
  });
  it('finds the shortest path, not the detour', () => {
    expect(dijkstra(g, 0, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(dijkstra(g, 10, 8)).toEqual([10, 9, 8]);
  });
  it('returns null when unreachable', () => {
    const g2 = buildGraph([
      ...nodes,
      { type: 'node', id: 200, lat: 11, lon: 105 },
      { type: 'node', id: 201, lat: 11, lon: 105.01 },
      { type: 'way', id: 9, nodes: [200, 201] },
      { type: 'way', id: 1, nodes: [0, 1] },
    ]);
    expect(dijkstra(g2, 200, 0)).toBeNull();
  });
});

describe('path, calibration and simplification', () => {
  const g = buildGraph(elements);
  const path = buildPath(g, stations);
  const full = calibrateKm(
    path.points,
    path.anchorIdx,
    stations.map((s) => s.km),
  );

  it('chains station paths without duplicating joints', () => {
    expect(path.points).toHaveLength(11);
    expect(path.anchorIdx).toEqual([0, 5, 10]);
  });
  it('gives anchors exact km and interpolates monotonically between', () => {
    expect(full[0]?.km).toBe(0);
    expect(full[5]?.km).toBe(5.5);
    expect(full[10]?.km).toBe(11);
    for (let i = 1; i < full.length; i++) expect(full[i]!.km).toBeGreaterThan(full[i - 1]!.km);
    expect(full[1]?.km).toBeCloseTo(1.1, 5);
  });
  it('clamps km outside the anchor range', () => {
    const pts = calibrateKm(path.points, [2, 8], [20, 30]);
    expect(pts[0]?.km).toBe(20);
    expect(pts[10]?.km).toBe(30);
  });
  it('simplify drops collinear points but keeps anchors', () => {
    const out = simplify(full, path.anchorIdx, 25);
    expect(out.map((p) => p.km)).toEqual([0, 5.5, 11]);
    const bent = full.map((p, i) => (i === 3 ? { ...p, lat: p.lat + 0.01 } : p));
    expect(simplify(bent, [], 25).some((p) => p.km === bent[3]!.km)).toBe(true);
    expect(simplify(bent, [7], 25).some((p) => p.km === bent[7]!.km)).toBe(true);
  });
});

describe('validateTrackQuality', () => {
  const g = buildGraph(elements);
  const path = buildPath(g, stations);
  const lenKm = cumulative(path.points).at(-1)! / 1000;
  const consistent: AnchorStation[] = [
    { ...stations[0]!, km: 0 },
    { ...stations[1]!, km: lenKm / 2 },
    { ...stations[2]!, km: lenKm },
  ];
  const run = (sts: AnchorStation[]) => {
    const full = calibrateKm(
      path.points,
      path.anchorIdx,
      sts.map((s) => s.km),
    );
    return validateTrackQuality({ full, stations: sts, anchorIdx: path.anchorIdx, output: full });
  };

  it('passes a consistent track', () => {
    const r = run(consistent);
    expect(r.errors).toEqual([]);
    expect(r.maxStationDistM).toBeLessThan(100);
  });
  it('catches a station too far from the path', () => {
    const r = run(consistent.map((s, i) => (i === 1 ? { ...s, lat: 10.03 } : s)));
    expect(r.errors.some((e) => e.includes('station B'))).toBe(true);
  });
  it('catches a segment whose length disagrees with its km', () => {
    const r = run(consistent.map((s, i) => (i === 1 ? { ...s, km: lenKm * 0.8 } : s)));
    expect(r.errors.some((e) => e.startsWith('segment A-B'))).toBe(true);
  });
  it('allows 1.5 km on a short segment, where 15 % is finer than whole-km data', () => {
    // Segments of about 5.5 km: 1.3 km off is more than 15 % but allowed, 1.8 km is not.
    const moved = (km: number) => run(consistent.map((s, i) => (i === 1 ? { ...s, km: lenKm / 2 + km } : s)));
    expect(moved(-1.3).errors).toEqual([]);
    expect(moved(-1.8).errors.length).toBeGreaterThan(0);
  });
  it('allows 2 km in total on a short line', () => {
    const totals = (km: number) =>
      run(consistent.map((s) => ({ ...s, km: s.km * (1 + km / lenKm) }))).errors.filter((e) => e.startsWith('total'));
    expect(totals(1.8)).toEqual([]);
    expect(totals(2.2)).toHaveLength(1);
  });
});

describe('fetchOverpass', () => {
  it('falls back to the next endpoint and POSTs the query as `data`', async () => {
    const calls: { url: string; body: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      if (calls.length === 1) return new Response('busy', { status: 504 });
      return new Response(JSON.stringify({ elements: [{ type: 'node', id: 1 }] }));
    }) as unknown as typeof fetch;
    const r = await fetchOverpass('q', ['https://a', 'https://b'], fake);
    expect(r.endpoint).toBe('https://b');
    expect(calls[1]?.body).toBe('data=q');
  });
  it('reports every failure', async () => {
    const fake = (async () => new Response('<html>no</html>')) as unknown as typeof fetch;
    await expect(fetchOverpass('q', ['https://a'], fake)).rejects.toThrow(/https:\/\/a: non-JSON/);
  });
});
