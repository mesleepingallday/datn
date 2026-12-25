import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addDays, lineOrder } from '@vr/core';
import type { RawNetworkDay } from './network-api';
import { convertGiotaugiave, stationInputs, type RawTrain, type StationCoord } from './to-curated';
import { convertNetwork } from './to-network';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(`${root}${p}`, 'utf8')) as T;
const write = (p: string, v: unknown): void =>
  writeFileSync(`${root}${p}`, `${JSON.stringify(v, null, 2)}\n`);

const raw = Array.from({ length: 10 }, (_, i) =>
  read<RawTrain>(`data/raw/giotaugiave/SE${i + 1}.json`),
);
const coords = read<StationCoord[]>('data/curated/station-coords.json');
const northSouth = convertGiotaugiave(raw, coords);

const NETWORK = 'data/raw/giotaugiave/network';
const days = readdirSync(`${root}${NETWORK}`)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => read<RawNetworkDay>(`${NETWORK}/${f}`));
const first = days[0]?.date;
if (!first || days.length !== 7 || days.some((d, i) => d.date !== addDays(first, i))) {
  throw new Error(`${NETWORK} must hold seven days in a row`);
}
const mainLine = lineOrder(
  northSouth.trains,
  northSouth.stations.map((s) => ({ ...s, aliases: s.aliases ?? [] })),
);
const network = convertNetwork(days, mainLine.map(({ code, km }) => ({ code, km })));

const codes = new Set([
  ...northSouth.stations.map((s) => s.code),
  ...network.lines.flatMap((l) => l.stations.map((s) => s.code)),
]);
const missing = [...codes].filter((code) => !coords.some((c) => c.code === code));
if (missing.length > 0) throw new Error(`missing coordinates for ${missing.join(', ')}`);
const stations = stationInputs(codes, coords);

write('data/curated/stations.json', stations);
write('data/curated/trains.json', northSouth.trains);
write('data/curated/network-trains.json', network.trains);
write('data/curated/lines.json', { lines: network.lines });
for (const { code, sameAs } of network.dropped) console.log(`dropped ${code}: the same train as ${sameAs}`);
for (const note of network.notes) console.log(`note: ${note}`);
console.log(`Wrote ${stations.length} stations, ${northSouth.trains.length} + ${network.trains.length} trains, ${network.lines.length} lines`);
