import { fileURLToPath } from 'node:url';
import { countsInAll, countsPerLine, readCurated } from './curated';

const result = readCurated(process.env.VR_DATA_DIR || fileURLToPath(new URL('../../../data/curated/', import.meta.url)));
if (!result.ok) {
  for (const e of result.errors) console.error(e);
  process.exit(1);
}
console.log(`OK: ${countsInAll(result.data)}`);
for (const line of countsPerLine(result.data)) console.log(line);
