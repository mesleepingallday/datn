import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAIN_LINE_ID, type Train } from '@vr/core';
import { validateDataset, validateNetwork } from './dataset';
import type { Station } from './queries';
import type { NetworkSeed } from './seed';

export type CuratedDataset = { stations: Station[]; trains: Train[]; network: NetworkSeed };

const FILES = ['stations.json', 'trains.json', 'network-trains.json', 'lines.json', 'line-tracks.json'] as const;

/** Reads and checks the files of a `data/curated` folder, ready for `seedDataset`. */
export function readCurated(dir: string): { ok: true; data: CuratedDataset } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const read = (name: string): unknown => {
    try {
      return JSON.parse(readFileSync(join(dir, name), 'utf8'));
    } catch (e) {
      const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
      errors.push(`${name}: ${missing ? 'file not found' : (e as Error).message}`);
      return null;
    }
  };
  const [stations, northSouthTrains, networkTrains, linesFile, tracksFile] = FILES.map(read);
  if (errors.length > 0) return { ok: false, errors };

  const northSouth = validateDataset(stations, northSouthTrains);
  if (!northSouth.ok) return northSouth;
  // The sync writes these trains, and knows the main line only.
  const elsewhere = northSouth.data.trains.filter((t) => t.lineId !== MAIN_LINE_ID);
  if (elsewhere.length > 0) {
    return { ok: false, errors: elsewhere.map((t) => `trains.json: ${t.code} is on line ${t.lineId}, not ${MAIN_LINE_ID}`) };
  }
  const others = validateDataset(stations, networkTrains);
  if (!others.ok) return others;

  const all = [...northSouth.data.trains, ...others.data.trains];
  const network = validateNetwork(stations, all, linesFile, tracksFile);
  if (!network.ok) return network;
  const { lines, tracks } = network.data;
  return { ok: true, data: { ...northSouth.data, network: { trains: others.data.trains, lines, tracks } } };
}

/** One text per line, with how much of everything it has. */
export function countsPerLine({ trains, network }: CuratedDataset): string[] {
  return network.lines.map((line) => {
    const onLine = [...trains, ...network.trains].filter((t) => t.lineId === line.id).length;
    const points = network.tracks[line.id]?.length ?? 0;
    return `${line.id}: ${onLine} trains, ${line.stations.length} stations, ${points} track points`;
  });
}

/** What the whole dataset has, in one text. */
export function countsInAll({ stations, trains, network }: CuratedDataset): string {
  const lines = `${network.lines.length} line${network.lines.length === 1 ? '' : 's'}`;
  return `${stations.length} stations, ${trains.length} + ${network.trains.length} trains, ${lines}`;
}
