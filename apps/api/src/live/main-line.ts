import { MAIN_LINE_ID, type NetworkStation, type Train } from '@vr/core';
import { listNetworkLines, listTrains, type Db } from '@vr/db';
import { placeableTrains } from './placeable';

/**
 * The North–South line, the only one with incidents: all its stations by km,
 * also those where no train stops, and the trains that run on it.
 * `otherStations` are the names of the stations that only other lines have,
 * such as Quy Nhơn: those lines count their km from their own start.
 * `otherTrainCodes` are the trains of those lines.
 */
export async function loadMainLine(db: Db): Promise<{ line: NetworkStation[]; trains: Train[]; otherStations: string[]; otherTrainCodes: string[] }> {
  const [trains, lines] = await Promise.all([listTrains(db), listNetworkLines(db)]);
  const main = lines.find((l) => l.id === MAIN_LINE_ID);
  if (!main) throw new Error(`No rail line ${MAIN_LINE_ID} in the database`);
  const own = new Set(main.stations.map((s) => s.code));
  const others = lines.flatMap((l) => l.stations).filter((s) => !own.has(s.code));
  const otherStations = [...new Set(others.flatMap((s) => [s.nameVi, ...s.aliases]))];
  return {
    line: main.stations,
    otherStations,
    trains: placeableTrains(trains, lines).filter((t) => t.lineId === MAIN_LINE_ID),
    otherTrainCodes: trains.filter((t) => t.lineId !== MAIN_LINE_ID).map((t) => t.code),
  };
}
