import { MAIN_LINE_ID, type Train } from '@vr/core';
import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import type { Db, Tx } from './client';
import { mainLineStations } from './main-line';
import { listStations, type StationInput } from './queries';
import { lineStations, timetableVersions, trainStops, trains } from './schema';
import { replaceTrains, upsertLineStations, upsertStations } from './seed';

// Every write takes a transaction: a version may only change together with the data it describes.

export type TimetableVersion = typeof timetableVersions.$inferSelect;

/** The source's version with this status. There is at most one active and one candidate version. */
export async function findVersion(
  tx: Tx,
  sourceId: string,
  status: 'active' | 'candidate',
): Promise<TimetableVersion | null> {
  const rows = await tx
    .select()
    .from(timetableVersions)
    .where(and(eq(timetableVersions.sourceId, sourceId), eq(timetableVersions.status, status)));
  return rows[0] ?? null;
}

/** The version last seen with this status, without the raw data. For reports. */
export async function latestVersion(db: Db, sourceId: string, status: TimetableVersion['status']) {
  const { id, diff, rejectReason, fetchedAt, lastSeenAt } = timetableVersions;
  const rows = await db
    .select({ id, status: timetableVersions.status, diff, rejectReason, fetchedAt, lastSeenAt })
    .from(timetableVersions)
    .where(and(eq(timetableVersions.sourceId, sourceId), eq(timetableVersions.status, status)))
    .orderBy(desc(lastSeenAt))
    .limit(1);
  return rows[0] ?? null;
}

/** The row for content that was already rejected for this reason. */
export async function findRejection(
  tx: Tx,
  sourceId: string,
  contentHash: string,
  reason: string,
): Promise<TimetableVersion | null> {
  const rows = await tx
    .select()
    .from(timetableVersions)
    .where(
      and(
        eq(timetableVersions.sourceId, sourceId),
        eq(timetableVersions.status, 'rejected'),
        eq(timetableVersions.contentHash, contentHash),
        eq(timetableVersions.rejectReason, reason),
      ),
    );
  return rows[0] ?? null;
}

export async function insertVersion(tx: Tx, version: typeof timetableVersions.$inferInsert): Promise<void> {
  await tx.insert(timetableVersions).values(version);
}

export async function updateVersion(
  tx: Tx,
  id: string,
  patch: Partial<Pick<TimetableVersion, 'status' | 'rejectReason' | 'diff' | 'lastSeenAt'>>,
): Promise<void> {
  await tx.update(timetableVersions).set(patch).where(eq(timetableVersions.id, id));
}

/**
 * Replaces the North–South trains with a fetched timetable. A code the network
 * capture had is taken over; its other trains, every other line and all tracks
 * are left as they are. No station is deleted, also not from the main line and
 * not one that no train serves any more. A station that stays keeps its
 * aliases, and its facilities where the new data has none.
 *
 * The main line keeps its `timetable_date`, the older of the two dates it then
 * has, so that the app never says its timetable is newer than it is.
 */
export async function applyTimetable(tx: Tx, data: { stations: StationInput[]; trains: Train[] }): Promise<void> {
  const current = new Map((await listStations(tx)).map((s) => [s.code, s]));
  const stations = data.stations.map((s): StationInput => {
    const old = current.get(s.code);
    if (!old) return s;
    return {
      ...s,
      facilities: s.facilities.length > 0 ? s.facilities : old.facilities,
      aliases: [...new Set([...old.aliases, ...(s.aliases ?? [])])],
    };
  });
  await upsertStations(tx, stations);
  const gone = and(eq(trains.source, 'thongnhat'), notInArray(trains.code, data.trains.map((t) => t.code)));
  await tx.delete(trainStops).where(inArray(trainStops.trainCode, tx.select({ code: trains.code }).from(trains).where(gone)));
  await tx.delete(trains).where(gone);
  await replaceTrains(tx, data.trains, 'thongnhat');
  const stored = await tx
    .select({ code: lineStations.stationCode, km: lineStations.km })
    .from(lineStations)
    .where(eq(lineStations.lineId, MAIN_LINE_ID));
  await upsertLineStations(tx, MAIN_LINE_ID, mainLineStations(data.trains, await listStations(tx), stored));
}
