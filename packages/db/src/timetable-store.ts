import type { Train } from '@vr/core';
import { and, desc, eq } from 'drizzle-orm';
import type { Db, Tx } from './client';
import { listStations, type StationInput } from './queries';
import { timetableVersions } from './schema';
import { seedInTransaction } from './seed';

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
 * Seeds a fetched timetable. No station is deleted, also not one that no train
 * serves any more. A station that stays keeps its aliases, and its facilities
 * where the new data has none. The track is left as it is.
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
  const served = new Set(data.stations.map((s) => s.code));
  stations.push(...[...current.values()].filter((s) => !served.has(s.code)));
  await seedInTransaction(tx, { stations, trains: data.trains });
}
