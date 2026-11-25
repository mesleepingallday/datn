import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { convertGiotaugiave, type RawTrain, type StationCoord } from './to-curated';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(`${root}${p}`, 'utf8')) as T;
const write = (p: string, v: unknown): void =>
  writeFileSync(`${root}${p}`, `${JSON.stringify(v, null, 2)}\n`);

const raw = Array.from({ length: 10 }, (_, i) =>
  read<RawTrain>(`data/raw/giotaugiave/SE${i + 1}.json`),
);
const coords = read<StationCoord[]>('data/curated/station-coords.json');
const { stations, trains } = convertGiotaugiave(raw, coords);
write('data/curated/stations.json', stations);
write('data/curated/trains.json', trains);
console.log(`Wrote ${stations.length} stations, ${trains.length} trains`);
