import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAIN_LINE_ID, type Station } from '@vr/core';
import { buildLineTrack, joinMainLine, straightTrack } from './line-tracks';
import { buildGraph, fetchOverpass, relationQuery, type AnchorStation, type LinePoint, type OsmElement } from './osm-track';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(`${root}${p}`, 'utf8')) as T;
/** Captures are reused, so that a run gives the same tracks; this asks Overpass for all of them again. */
const refresh = process.argv.includes('--refresh');
const allowStraight = process.argv.includes('--allow-straight');

/** Main tracks in a box, for what no relation has: the two branches, and gaps in the relations. */
const boxQuery = (boxes: string[], wayIds: number[] = []): string => {
  const ways = [...boxes.map((b) => `way["railway"="rail"][!"service"](${b});`), ...wayIds.map((id) => `way(${id});`)];
  return `[out:json][timeout:180];(${ways.join('')});out skel;node(w);out skel qt;`;
};

const relationFile = (id: number): string => `overpass-relation-${id}.json`;
const RELATIONS = [2709148, 3539672, 8351998, 9101638, 9101640];
const CAPTURES: [file: string, query: string][] = [
  ...RELATIONS.map((id): [string, string] => [relationFile(id), relationQuery(id)]),
  // The Phan Thiết track meets the main line by a siding of Bình Thuận station.
  ['overpass-branch-phan-thiet.json', boxQuery(['10.9,107.98,11,108.12'], [262894204])],
  ['overpass-branch-quy-nhon.json', boxQuery(['13.75,109.12,13.83,109.25'])],
  // Short bridges missing from relations 8351998 (78 m) and 9101638 (48 m).
  ['overpass-gaps.json', boxQuery(['21.172,105.781,21.181,105.791', '21.73,106.683,21.74,106.693'])],
];

type LineSource = {
  relations: number[];
  /** The station where a branch joins the main line and goes on along it. */
  junction?: string;
  /** Stations where trains of the line change direction. */
  reversals?: string[];
};
const LINES: Record<string, LineSource> = {
  // Đà Nẵng is a terminus on a spur: every through train changes direction there.
  BN: { relations: [2709148], reversals: ['DNA'] },
  LC: { relations: [8351998] },
  HP: { relations: [3539672] },
  DD: { relations: [9101638] },
  TN: { relations: [9101640] },
  PT: { relations: [2709148], junction: 'MMA' },
  QN: { relations: [2709148], junction: 'DTR' },
};

type Capture = { osm3s: { timestamp_osm_base: string }; elements: OsmElement[] };

async function load(file: string, query: string): Promise<Capture> {
  const path = `data/raw/osm/${file}`;
  if (refresh || !existsSync(`${root}${path}`)) {
    console.log(`querying Overpass for ${file}...`);
    const res = await fetchOverpass(query, undefined, undefined, 4);
    writeFileSync(`${root}${path}`, res.body);
    console.log(`saved ${file} (${(res.body.length / 1024).toFixed(0)} KB) from ${res.endpoint}`);
  }
  const capture = read<Capture>(path);
  // Mirrors can be months behind, so the age of the data is worth a look.
  console.log(`${file}: data of ${capture.osm3s.timestamp_osm_base}`);
  return capture;
}

mkdirSync(`${root}data/raw/osm`, { recursive: true });
const captures: Capture[] = [];
for (const [file, query] of CAPTURES) captures.push(await load(file, query));
const graph = buildGraph(captures.flatMap((c) => c.elements));
console.log(`graph: ${graph.coords.size} nodes`);

const stations = new Map(read<Station[]>('data/curated/stations.json').map((s) => [s.code, s]));
const { lines } = read<{ lines: { id: string; stations: { code: string; km: number }[] }[] }>('data/curated/lines.json');
const anchors = new Map<string, AnchorStation[]>(
  lines.map((line) => [
    line.id,
    line.stations.map(({ code, km }) => {
      const s = stations.get(code);
      if (!s) throw new Error(`line ${line.id}: unknown station ${code}`);
      return { code, km, lat: s.lat, lng: s.lng };
    }),
  ]),
);
const kmOf = (line: string, code: string): number => {
  const s = anchors.get(line)?.find((a) => a.code === code);
  if (!s) throw new Error(`line ${line} has no station ${code}`);
  return s.km;
};

type Track = { relations: number[]; method: 'osm' | 'straight'; points: LinePoint[] };
const tracks: Record<string, Track> = {};
const straight: string[] = [];

// The main line first: the branches go on along its track.
for (const id of [MAIN_LINE_ID, ...[...anchors.keys()].filter((l) => l !== MAIN_LINE_ID)]) {
  const source = LINES[id];
  if (!source) throw new Error(`line ${id} has no OpenStreetMap source`);
  const lineAnchors = anchors.get(id)!;
  let points: LinePoint[] | null = null;
  try {
    const t = buildLineTrack(graph, lineAnchors, source.reversals);
    const r = t.report;
    console.log(
      `[${id}] path ${r.totalPathKm.toFixed(1)} km vs line ${r.totalLineKm} km; stations at most ${r.maxStationDistM.toFixed(0)} m away; ${t.points.length} points`,
    );
    for (const s of r.segments.filter((x) => Math.abs(x.error) > 0.15)) {
      console.log(`  over 15 %: ${s.from}-${s.to}: path ${s.pathKm.toFixed(1)} vs ${s.lineKm} km`);
    }
    for (const v of t.reversals.filter((x) => x.known)) console.log(`  known reversal at ${v.near}`);
    if (t.passed.length > 0) console.log(`  passes by the nearest track of ${t.passed.join(', ')}`);
    for (const e of t.errors) console.error(`  FAIL ${e}`);
    if (t.errors.length === 0) points = t.points;
  } catch (e) {
    console.error(`[${id}] FAIL ${(e as Error).message}`);
  }
  const main = tracks[MAIN_LINE_ID];
  if (points && source.junction && main?.method === 'osm') {
    points = joinMainLine(points, kmOf(id, source.junction), main.points, kmOf(MAIN_LINE_ID, source.junction));
  }
  if (!points) straight.push(id);
  tracks[id] = {
    relations: source.relations,
    method: points ? 'osm' : 'straight',
    points: (points ?? straightTrack(lineAnchors)).map((p) => ({
      lat: Number(p.lat.toFixed(5)),
      lng: Number(p.lng.toFixed(5)),
      km: Number(p.km.toFixed(3)),
    })),
  };
}

if (straight.length > 0) {
  console.error(`\n!!! NO OPENSTREETMAP TRACK FOR ${straight.join(', ')}: STRAIGHT LINES BETWEEN STATIONS !!!`);
  if (!allowStraight) {
    console.error('line-tracks.json not written. Pass --allow-straight to accept this.');
    process.exit(1);
  }
}

const newest = captures.map((c) => c.osm3s.timestamp_osm_base).sort().at(-1)!;
const out = 'data/curated/line-tracks.json';
const file = {
  source: 'OpenStreetMap',
  license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors',
  capturedAt: new Date(newest).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }),
  lines: Object.fromEntries(lines.map((l) => [l.id, tracks[l.id]])),
};
writeFileSync(`${root}${out}`, `${JSON.stringify(file)}\n`);
console.log(`Wrote ${out}: ${(statSync(`${root}${out}`).size / 1024).toFixed(0)} KB`);
