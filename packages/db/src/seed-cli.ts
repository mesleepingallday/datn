import { fileURLToPath } from 'node:url';
import { createDb, migrate } from './client';
import { countsInAll, countsPerLine, readCurated } from './curated';
import { seedDataset } from './seed';

const result = readCurated(fileURLToPath(new URL('../../../data/curated/', import.meta.url)));
if (!result.ok) {
  for (const e of result.errors) console.error(e);
  process.exit(1);
}

const db = await createDb();
try {
  await migrate(db);
  await seedDataset(db, result.data);
  console.log(`seeded ${countsInAll(result.data)}`);
  for (const line of countsPerLine(result.data)) console.log(line);
} finally {
  await db.$client.close();
}
