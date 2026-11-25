import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb, migrate } from './client';
import { validateDataset } from './dataset';
import { seedDataset } from './seed';

const dir = fileURLToPath(new URL('../../../data/curated/', import.meta.url));
const read = (name: string): unknown => JSON.parse(readFileSync(`${dir}${name}`, 'utf8'));

const result = validateDataset(read('stations.json'), read('trains.json'));
if (!result.ok) {
  for (const e of result.errors) console.error(e);
  process.exit(1);
}

const db = await createDb();
try {
  await migrate(db);
  await seedDataset(db, result.data);
  console.log(`seeded ${result.data.stations.length} stations, ${result.data.trains.length} trains`);
} finally {
  await db.$client.close();
}
