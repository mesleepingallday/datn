import { MAIN_LINE_ID, type NetworkStation, type Train } from '@vr/core';
import { listNetworkLines, listTrains, type Db } from '@vr/db';
import { placeableTrains } from './placeable';

/**
 * The North–South line, the only one with incidents: all its stations by km,
 * also those where no train stops, and the trains that run on it.
 */
export async function loadMainLine(db: Db): Promise<{ line: NetworkStation[]; trains: Train[] }> {
  const [trains, lines] = await Promise.all([listTrains(db), listNetworkLines(db)]);
  const main = lines.find((l) => l.id === MAIN_LINE_ID);
  if (!main) throw new Error(`No rail line ${MAIN_LINE_ID} in the database`);
  return { line: main.stations, trains: placeableTrains(trains, lines).filter((t) => t.lineId === MAIN_LINE_ID) };
}
