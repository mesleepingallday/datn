import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Train } from '@vr/core';
import { validateDataset, validateNetwork } from './dataset';
import type { Station } from './queries';
import type { NetworkSeed } from './seed';

export type CuratedDataset = { stations: Station[]; trains: Train[]; network: NetworkSeed };

/** Reads and checks the files of a `data/curated` folder, ready for `seedDataset`. A missing file throws. */
export function readCurated(dir: string): { ok: true; data: CuratedDataset } | { ok: false; errors: string[] } {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const stations = read('stations.json');
  const northSouth = validateDataset(stations, read('trains.json'));
  if (!northSouth.ok) return northSouth;
  const others = validateDataset(stations, read('network-trains.json'));
  if (!others.ok) return others;

  const all = [...northSouth.data.trains, ...others.data.trains];
  const network = validateNetwork(stations, all, read('lines.json'), read('line-tracks.json'));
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
