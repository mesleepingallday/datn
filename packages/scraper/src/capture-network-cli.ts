// Captures a week of the "train times by date" API, then converts it:
//   pnpm data:network [--from YYYY-MM-DD]   (default: today in Vietnam)
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isValidLocalDate, vnToday } from '@vr/core';
import { captureNetwork } from './network-api';

const OUT = fileURLToPath(new URL('../../../data/raw/giotaugiave/network/', import.meta.url));

const { values } = parseArgs({ options: { from: { type: 'string' } } });
const from = values.from ?? vnToday();
if (!isValidLocalDate(from)) throw new Error(`--from must be YYYY-MM-DD, got "${from}"`);

// Nothing is written until the whole week is there: a partial one must never be converted.
const days = await captureNetwork(from, 7, { log: console.log });
mkdirSync(OUT, { recursive: true });
for (const day of days) writeFileSync(`${OUT}${day.date}.json`, `${JSON.stringify(day)}\n`);
const written = new Set(days.map((day) => `${day.date}.json`));
for (const file of readdirSync(OUT)) if (file.endsWith('.json') && !written.has(file)) rmSync(`${OUT}${file}`);

await import('./to-curated-cli');
