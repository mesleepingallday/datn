import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { LinePoint } from '@vr/core';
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

const trackFile = 'line-track.json';
const track = existsSync(`${dir}${trackFile}`) ? (read(trackFile) as { points: LinePoint[] }).points : undefined;

const db = await createDb();
try {
  await migrate(db);
  await seedDataset(db, track ? { ...result.data, track } : result.data);
  console.log(
    `seeded ${result.data.stations.length} stations, ${result.data.trains.length} trains` +
      (track ? `, ${track.length} track points` : ''),
  );
} finally {
  await db.$client.close();
}
