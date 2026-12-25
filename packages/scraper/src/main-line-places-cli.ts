/**
 * Builds data/curated/main-line-places.json from the committed capture, without the network.
 * `--refresh` asks Overpass for the capture again.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAIN_LINE_ID, type Station } from '@vr/core';
import { buildPlaces, type PlaceElement } from './main-line-places';
import { fetchOverpass, OVERPASS_ENDPOINTS, type LinePoint } from './osm-track';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(`${root}${p}`, 'utf8')) as T;
const capturePath = 'data/raw/osm/overpass-stations-main-line.json';

/** Stations, halts, yards and sites with a name within 1.5 km of the ways of the main line relation. */
const QUERY =
  '[out:json][timeout:180];rel(2709148);way(r)->.line;' +
  'nwr(around.line:1500)["railway"~"^(station|halt|yard|site)$"]["name"];out center;';

async function capture(): Promise<void> {
  const [main, mirror] = OVERPASS_ENDPOINTS as [string, string];
  // The main server twice, then one mirror, once.
  const res = await fetchOverpass(QUERY, [main], fetch, 2, 30_000).catch((e: Error) => {
    console.error(e.message);
    return fetchOverpass(QUERY, [mirror]);
  });
  writeFileSync(`${root}${capturePath}`, res.body);
  console.log(`saved ${capturePath} (${(res.body.length / 1024).toFixed(0)} KB) from ${res.endpoint}`);
}

if (process.argv.includes('--refresh') || !existsSync(`${root}${capturePath}`)) await capture();
const { osm3s, elements } = read<{ osm3s: { timestamp_osm_base: string }; elements: PlaceElement[] }>(capturePath);
console.log(`capture: ${elements.length} elements, data of ${osm3s.timestamp_osm_base}`);

const byCode = new Map(read<Station[]>('data/curated/stations.json').map((s) => [s.code, s]));
const { lines } = read<{ lines: { id: string; stations: { code: string; km: number }[] }[] }>('data/curated/lines.json');
const known = lines
  .find((l) => l.id === MAIN_LINE_ID)!
  .stations.map(({ code, km }) => {
    const s = byCode.get(code);
    if (!s) throw new Error(`unknown station ${code}`);
    return { nameVi: s.nameVi, km, lat: s.lat, lng: s.lng };
  });
const track = read<{ lines: Record<string, { points: LinePoint[] }> }>('data/curated/line-tracks.json').lines[
  MAIN_LINE_ID
]!.points;

const { stations, checks, sameName } = buildPlaces(elements, track, known);

const errors = checks.map((c) => Math.abs(c.projectedKm - c.storedKm)).sort((a, b) => a - b);
const median = errors.length ? (errors[(errors.length - 1) >> 1]! + errors[errors.length >> 1]!) / 2 : 0;
console.log(
  `${stations.length} stations; ${known.length} known, ${checks.length} of them in the capture; ` +
    `km error max ${errors.at(-1)?.toFixed(2)}, median ${median.toFixed(2)}`,
);
for (const c of checks.filter((x) => Math.abs(x.projectedKm - x.storedKm) > 1)) {
  console.log(`  ${c.nameVi}: stored ${c.storedKm}, projected ${c.projectedKm.toFixed(2)}`);
}
const unseen = known.filter((k) => !checks.some((c) => c.nameVi === k.nameVi));
if (unseen.length) console.log(`  not in the capture: ${unseen.map((k) => k.nameVi).join(', ')}`);
if (sameName.length) console.log(`  one name, several places: ${sameName.join(', ')}`);

const out = 'data/curated/main-line-places.json';
const file = {
  source: 'OpenStreetMap',
  license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors',
  capturedAt: new Date(osm3s.timestamp_osm_base).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }),
  stations,
};
// One station a line, so that a change to the data is readable.
const rows = stations.map((s) => `    ${JSON.stringify(s)}`).join(',\n');
writeFileSync(`${root}${out}`, `${JSON.stringify({ ...file, stations: [] }, null, 2).replace('[]', `[\n${rows}\n  ]`)}\n`);
console.log(`Wrote ${out}`);
