/** Pure helpers to turn OpenStreetMap railway ways into a km-calibrated track polyline. */

export type LinePoint = { lat: number; lng: number; km: number };
export type LatLng = { lat: number; lng: number };
export type AnchorStation = { code: string; lat: number; lng: number; km: number };

export type OsmNode = { type: 'node'; id: number; lat: number; lon: number };
export type OsmWay = { type: 'way'; id: number; nodes: number[] };
export type OsmElement = OsmNode | OsmWay | { type: string; id: number };

export type Graph = {
  coords: Map<number, LatLng>;
  adj: Map<number, { to: number; w: number }[]>;
};

const R = 6371008.8;
const rad = (d: number): number => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildGraph(elements: OsmElement[]): Graph {
  const all = new Map<number, LatLng>();
  for (const e of elements) {
    if (e.type === 'node') {
      const n = e as OsmNode;
      all.set(n.id, { lat: n.lat, lng: n.lon });
    }
  }
  const coords = new Map<number, LatLng>();
  const adj = new Map<number, { to: number; w: number }[]>();
  const link = (a: number, b: number, w: number): void => {
    let list = adj.get(a);
    if (!list) adj.set(a, (list = []));
    list.push({ to: b, w });
  };
  for (const e of elements) {
    if (e.type !== 'way') continue;
    const way = e as OsmWay;
    for (let i = 0; i + 1 < way.nodes.length; i++) {
      const a = way.nodes[i];
      const b = way.nodes[i + 1];
      if (a === undefined || b === undefined || a === b) continue;
      const pa = all.get(a);
      const pb = all.get(b);
      if (!pa || !pb) continue;
      coords.set(a, pa);
      coords.set(b, pb);
      const w = haversine(pa, pb);
      link(a, b, w);
      link(b, a, w);
    }
  }
  return { coords, adj };
}

/** Node ids of the largest connected component (stray siding fragments are excluded). */
export function largestComponent(graph: Graph): Set<number> {
  const seen = new Set<number>();
  let best: number[] = [];
  for (const start of graph.coords.keys()) {
    if (seen.has(start)) continue;
    const members = [start];
    seen.add(start);
    for (let i = 0; i < members.length; i++) {
      for (const { to } of graph.adj.get(members[i]!) ?? []) {
        if (!seen.has(to)) {
          seen.add(to);
          members.push(to);
        }
      }
    }
    if (members.length > best.length) best = members;
  }
  return new Set(best);
}

export function nearestNode(
  graph: Graph,
  p: LatLng,
  only?: Set<number>,
): { id: number; distM: number } | null {
  let best: { id: number; distM: number } | null = null;
  for (const [id, c] of graph.coords) {
    if (only && !only.has(id)) continue;
    // Cheap reject using degrees before the exact distance.
    if (best && (Math.abs(c.lat - p.lat) > 0.05 || Math.abs(c.lng - p.lng) > 0.05)) continue;
    const d = haversine(p, c);
    if (!best || d < best.distM) best = { id, distM: d };
  }
  return best;
}

class MinHeap {
  private items: [number, number][] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: [number, number]): void {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p]![0] <= a[i]![0]) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): [number, number] | undefined {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0 && last) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]![0] < a[m]![0]) m = l;
        if (r < a.length && a[r]![0] < a[m]![0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}

/** Shortest path (node ids, inclusive) or null when unreachable. */
export function dijkstra(graph: Graph, from: number, to: number): number[] | null {
  const dist = new Map<number, number>([[from, 0]]);
  const prev = new Map<number, number>();
  const heap = new MinHeap();
  heap.push([0, from]);
  while (heap.size > 0) {
    const [d, u] = heap.pop()!;
    if (u === to) break;
    if (d > (dist.get(u) ?? Infinity)) continue;
    for (const { to: v, w } of graph.adj.get(u) ?? []) {
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
        heap.push([nd, v]);
      }
    }
  }
  if (!dist.has(to)) return null;
  const path = [to];
  let cur = to;
  while (cur !== from) {
    const p = prev.get(cur);
    if (p === undefined) return null;
    path.push(p);
    cur = p;
  }
  return path.reverse();
}

export type RawPath = {
  points: LatLng[];
  /** Index into `points` of each station's anchor vertex, aligned with the input stations. */
  anchorIdx: number[];
  /** Metres from the start of the path to each anchor vertex. */
  anchorS: number[];
  /** Nearest-node snap distance (m) per station. */
  snapM: number[];
};

/** Chain Dijkstra paths between consecutive stations (given in line order). */
export function buildPath(graph: Graph, stations: AnchorStation[]): RawPath {
  const anchorNode: number[] = [];
  const snapM: number[] = [];
  const main = largestComponent(graph);
  for (const s of stations) {
    const n = nearestNode(graph, s, main);
    if (!n) throw new Error(`no graph node near ${s.code}`);
    anchorNode.push(n.id);
    snapM.push(n.distM);
  }
  const ids: number[] = [];
  const anchorIdx: number[] = [];
  for (let i = 0; i < stations.length; i++) {
    const node = anchorNode[i]!;
    if (i === 0) {
      ids.push(node);
    } else {
      const seg = dijkstra(graph, anchorNode[i - 1]!, node);
      if (!seg) throw new Error(`no path between ${stations[i - 1]!.code} and ${stations[i]!.code}`);
      for (const id of seg.slice(1)) ids.push(id);
    }
    anchorIdx.push(ids.length - 1);
  }
  // Drop zero-length steps (distinct nodes at the same position) so km stays strictly increasing.
  const points: LatLng[] = [];
  const remap: number[] = [];
  for (const id of ids) {
    const c = graph.coords.get(id)!;
    const last = points[points.length - 1];
    if (last && haversine(last, c) < 0.01) {
      remap.push(points.length - 1);
      continue;
    }
    points.push(c);
    remap.push(points.length - 1);
  }
  const idx = anchorIdx.map((i) => remap[i]!);
  const s = cumulative(points);
  return { points, anchorIdx: idx, anchorS: idx.map((i) => s[i]!), snapM };
}

/** Cumulative path length in metres at every vertex. */
export function cumulative(points: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) out.push(out[i - 1]! + haversine(points[i - 1]!, points[i]!));
  return out;
}

/**
 * Linear referencing: every vertex gets a km, interpolated by path length between
 * consecutive station anchors (clamped before the first / after the last).
 */
export function calibrateKm(points: LatLng[], anchorIdx: number[], anchorKm: number[]): LinePoint[] {
  const s = cumulative(points);
  return points.map((p, i) => {
    const first = anchorIdx[0]!;
    const lastA = anchorIdx.length - 1;
    let km: number;
    if (i <= first) km = anchorKm[0]!;
    else if (i >= anchorIdx[lastA]!) km = anchorKm[lastA]!;
    else {
      let a = 0;
      while (a + 1 < anchorIdx.length && anchorIdx[a + 1]! <= i) a++;
      const s0 = s[anchorIdx[a]!]!;
      const s1 = s[anchorIdx[a + 1]!]!;
      const t = s1 > s0 ? (s[i]! - s0) / (s1 - s0) : 0;
      km = anchorKm[a]! + t * (anchorKm[a + 1]! - anchorKm[a]!);
    }
    return { lat: p.lat, lng: p.lng, km };
  });
}

/** Local metric (equirectangular) projection around a reference latitude. */
function toXY(p: LatLng, lat0: number): [number, number] {
  return [rad(p.lng) * R * Math.cos(rad(lat0)), rad(p.lat) * R];
}

function segDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Distance in metres from `p` to the polyline. */
export function distanceToPolyline(p: LatLng, line: LatLng[]): number {
  const xy = toXY(p, p.lat);
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    // Skip segments clearly far away (about 0.05 degrees ~ 5 km).
    if (
      Math.min(a.lat, b.lat) > p.lat + 0.05 ||
      Math.max(a.lat, b.lat) < p.lat - 0.05 ||
      Math.min(a.lng, b.lng) > p.lng + 0.05 ||
      Math.max(a.lng, b.lng) < p.lng - 0.05
    )
      continue;
    best = Math.min(best, segDist(xy, toXY(a, p.lat), toXY(b, p.lat)));
  }
  return best;
}

/** Douglas-Peucker per section, always keeping the vertices in `keep`. */
export function simplify(points: LinePoint[], keep: number[], toleranceM: number): LinePoint[] {
  const n = points.length;
  if (n <= 2) return points;
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / n;
  const xy = points.map((p) => toXY(p, lat0));
  const kept = new Uint8Array(n);
  kept[0] = 1;
  kept[n - 1] = 1;
  for (const k of keep) if (k >= 0 && k < n) kept[k] = 1;
  const stack: [number, number][] = [];
  let prev = 0;
  for (let i = 1; i < n; i++) {
    if (kept[i]) {
      stack.push([prev, i]);
      prev = i;
    }
  }
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    let worst = -1;
    let worstD = toleranceM;
    for (let i = lo + 1; i < hi; i++) {
      const d = segDist(xy[i]!, xy[lo]!, xy[hi]!);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      kept[worst] = 1;
      stack.push([lo, worst], [worst, hi]);
    }
  }
  return points.filter((_, i) => kept[i]);
}

export type SegmentReport = {
  from: string;
  to: string;
  pathKm: number;
  lineKm: number;
  /** (path - line) / line. */
  error: number;
};

export type TrackReport = {
  errors: string[];
  segments: SegmentReport[];
  maxStationDistM: number;
  totalPathKm: number;
  totalLineKm: number;
};

export type ValidateInput = {
  /** Full-resolution calibrated path. */
  full: LinePoint[];
  stations: AnchorStation[];
  anchorIdx: number[];
  /** Points that will be written. */
  output: LinePoint[];
};

export const VN_BBOX = { minLat: 8, maxLat: 24, minLng: 102, maxLng: 110 };

export function validateTrackQuality(input: ValidateInput): TrackReport {
  const { full, stations, anchorIdx, output } = input;
  const errors: string[] = [];
  const s = cumulative(full);

  let maxStationDistM = 0;
  for (const st of stations) {
    const d = distanceToPolyline(st, full);
    maxStationDistM = Math.max(maxStationDistM, d);
    if (!(d <= 1000)) errors.push(`station ${st.code} is ${(d / 1000).toFixed(2)} km from the path (max 1 km)`);
  }

  const segments: SegmentReport[] = [];
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = stations[i]!;
    const b = stations[i + 1]!;
    const pathKm = (s[anchorIdx[i + 1]!]! - s[anchorIdx[i]!]!) / 1000;
    const lineKm = b.km - a.km;
    const error = lineKm > 0 ? (pathKm - lineKm) / lineKm : Infinity;
    segments.push({ from: a.code, to: b.code, pathKm, lineKm, error });
    if (!(Math.abs(error) <= 0.15)) {
      errors.push(
        `segment ${a.code}-${b.code}: path ${pathKm.toFixed(1)} km vs line ${lineKm} km (${(error * 100).toFixed(1)}%)`,
      );
    }
  }

  const totalPathKm = (s[s.length - 1] ?? 0) / 1000;
  const totalLineKm = (stations[stations.length - 1]?.km ?? 0) - (stations[0]?.km ?? 0);
  if (!(Math.abs(totalPathKm - totalLineKm) / totalLineKm <= 0.03)) {
    errors.push(`total path ${totalPathKm.toFixed(1)} km vs ${totalLineKm} km (max 3% off)`);
  }

  for (let i = 1; i < output.length; i++) {
    if (!(output[i]!.km > output[i - 1]!.km)) {
      errors.push(`km not strictly increasing at point ${i} (${output[i - 1]!.km} -> ${output[i]!.km})`);
      break;
    }
  }
  const b = VN_BBOX;
  for (const [i, p] of output.entries()) {
    if (p.lat < b.minLat || p.lat > b.maxLat || p.lng < b.minLng || p.lng > b.maxLng) {
      errors.push(`point ${i} (${p.lat}, ${p.lng}) is outside Vietnam's bounding box`);
      break;
    }
  }
  return { errors, segments, maxStationDistM, totalPathKm, totalLineKm };
}

export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export const RELATION_ID = 2709148;

export const relationQuery = `[out:json][timeout:180];rel(${RELATION_ID});way(r);(._;>;);out body;`;

/** Fallback: main-line rail ways in a padded bounding box around each pair of consecutive stations. */
export function corridorQuery(stations: LatLng[], pad = 0.08): string {
  const boxes: string[] = [];
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = stations[i]!;
    const b = stations[i + 1]!;
    const s = Math.min(a.lat, b.lat) - pad;
    const n = Math.max(a.lat, b.lat) + pad;
    const w = Math.min(a.lng, b.lng) - pad;
    const e = Math.max(a.lng, b.lng) + pad;
    const bb = `(${s.toFixed(4)},${w.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)})`;
    boxes.push(`way["railway"="rail"]["usage"="main"]${bb};way["railway"="rail"]["ref"~"ĐSBN"]${bb};`);
  }
  return `[out:json][timeout:180];(${boxes.join('')});(._;>;);out body;`;
}

export const USER_AGENT = 'vr-thesis-track-import/1.0';

/** POST a query to the first Overpass endpoint that answers; returns the raw JSON text. */
export async function fetchOverpass(
  query: string,
  endpoints: string[] = OVERPASS_ENDPOINTS,
  fetchFn: typeof fetch = fetch,
  rounds = 1,
  delayMs = 20_000,
): Promise<{ endpoint: string; body: string }> {
  const failures: string[] = [];
  for (const endpoint of Array.from({ length: rounds }, () => endpoints).flat()) {
    if (failures.length > 0 && failures.length % endpoints.length === 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    try {
      const res = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
        body: new URLSearchParams({ data: query }).toString(),
      });
      if (!res.ok) {
        failures.push(`${endpoint}: HTTP ${res.status}`);
        continue;
      }
      const body = await res.text();
      let parsed: { elements?: unknown[]; remark?: string };
      try {
        parsed = JSON.parse(body) as { elements?: unknown[]; remark?: string };
      } catch {
        failures.push(`${endpoint}: non-JSON reply: ${body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}`);
        continue;
      }
      if (!parsed.elements?.length) {
        failures.push(`${endpoint}: no elements${parsed.remark ? ` (${parsed.remark})` : ''}`);
        continue;
      }
      return { endpoint, body };
    } catch (e) {
      const cause = (e as { cause?: { message?: string } }).cause?.message;
      failures.push(`${endpoint}: ${(e as Error).message}${cause ? ` (${cause})` : ''}`);
    }
  }
  throw new Error(`all Overpass endpoints failed:\n${failures.join('\n')}`);
}
