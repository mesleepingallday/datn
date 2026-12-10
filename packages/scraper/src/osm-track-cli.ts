import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lineOrder, type Station, type Train } from '@vr/core';
import {
  RELATION_ID,
  buildGraph,
  buildPath,
  calibrateKm,
  corridorQuery,
  fetchOverpass,
  relationQuery,
  simplify,
  validateTrackQuality,
  type AnchorStation,
  type OsmElement,
  type TrackReport,
} from './osm-track';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(`${root}${p}`, 'utf8')) as T;
const offline = process.argv.includes('--offline');

const stationsRaw = read<Station[]>('data/curated/stations.json');
const trains = read<Train[]>('data/curated/trains.json');
const anchors: AnchorStation[] = lineOrder(trains, stationsRaw).map((s) => ({
  code: s.code,
  lat: s.lat,
  lng: s.lng,
  km: s.km,
}));
console.log(`${anchors.length} stations, km ${anchors[0]?.km}..${anchors[anchors.length - 1]?.km}`);

mkdirSync(`${root}data/raw/osm`, { recursive: true });

type Attempt = { name: string; file: string; endpoint: string; report: TrackReport; full: ReturnType<typeof calibrateKm>; anchorIdx: number[] };

async function attempt(name: string, file: string, query: string): Promise<Attempt> {
  const path = `${root}data/raw/osm/${file}`;
  let endpoint = 'cached';
  if (offline && existsSync(path)) {
    console.log(`[${name}] using cached ${file}`);
  } else {
    console.log(`[${name}] querying Overpass...`);
    const res = await fetchOverpass(query, undefined, undefined, 4);
    endpoint = res.endpoint;
    writeFileSync(path, res.body);
    console.log(`[${name}] saved ${file} (${(res.body.length / 1e6).toFixed(1)} MB) from ${endpoint}`);
  }
  const elements = (JSON.parse(readFileSync(path, 'utf8')) as { elements: OsmElement[] }).elements;
  const graph = buildGraph(elements);
  console.log(`[${name}] graph: ${graph.coords.size} nodes`);
  const raw = buildPath(graph, anchors);
  const full = calibrateKm(
    raw.points,
    raw.anchorIdx,
    anchors.map((a) => a.km),
  );
  const output = simplify(full, raw.anchorIdx, 25);
  const report = validateTrackQuality({ full, stations: anchors, anchorIdx: raw.anchorIdx, output });
  return { name, file, endpoint, report, full, anchorIdx: raw.anchorIdx };
}

function print(a: Attempt, outLen: number): void {
  const r = a.report;
  console.log(`[${a.name}] total path ${r.totalPathKm.toFixed(1)} km vs line ${r.totalLineKm} km; full ${a.full.length} pts; output ${outLen} pts`);
  console.log(`[${a.name}] max station distance from path: ${r.maxStationDistM.toFixed(0)} m`);
  const worst = [...r.segments].sort((x, y) => Math.abs(y.error) - Math.abs(x.error)).slice(0, 5);
  for (const s of worst) {
    console.log(`  worst ${s.from}-${s.to}: path ${s.pathKm.toFixed(1)} vs ${s.lineKm} km (${(s.error * 100).toFixed(1)}%)`);
  }
  for (const e of r.errors) console.error(`  FAIL ${e}`);
}

const attempts: Array<[string, string, () => string]> = [
  ['relation', 'overpass-relation-2709148.json', () => relationQuery],
  ['corridor', 'overpass-corridors.json', () => corridorQuery(anchors)],
];

let chosen: Attempt | null = null;
for (const [name, file, q] of attempts) {
  try {
    const a = await attempt(name, file, q());
    const out = simplify(a.full, a.anchorIdx, 25);
    print(a, out.length);
    if (a.report.errors.length === 0) {
      chosen = a;
      break;
    }
  } catch (e) {
    console.error(`[${name}] failed: ${(e as Error).message}`);
  }
}

if (!chosen) {
  console.error('No attempt passed validation; line-track.json not written.');
  process.exit(1);
}

const points = simplify(chosen.full, chosen.anchorIdx, 25).map((p) => ({
  lat: Number(p.lat.toFixed(5)),
  lng: Number(p.lng.toFixed(5)),
  km: Number(p.km.toFixed(3)),
}));
const track = {
  source: 'OpenStreetMap',
  license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors',
  capturedAt: new Date().toISOString().slice(0, 10),
  relation: RELATION_ID,
  points,
};
writeFileSync(`${root}data/curated/line-track.json`, `${JSON.stringify(track)}\n`);
const size = statSync(`${root}data/curated/line-track.json`).size;
console.log(`Wrote data/curated/line-track.json: ${points.length} points, ${(size / 1024).toFixed(0)} KB (source: ${chosen.name}, ${chosen.endpoint})`);
