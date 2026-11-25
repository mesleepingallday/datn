import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateDataset } from './dataset';

const envDir = process.env.VR_DATA_DIR;
const dir = envDir ? `${envDir.replace(/[\/]+$/, '')}/` : fileURLToPath(new URL('../../../data/curated/', import.meta.url));
const read = (name: string): unknown => JSON.parse(readFileSync(`${dir}${name}`, 'utf8'));

const result = validateDataset(read('stations.json'), read('trains.json'));
if (result.ok) {
  console.log(`OK: ${result.data.stations.length} stations, ${result.data.trains.length} trains`);
} else {
  for (const e of result.errors) console.error(e);
  process.exit(1);
}
