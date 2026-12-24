import {
  addDays,
  MAIN_LINE_ID,
  vnToday,
  type Incident,
  type IncidentKind,
  type IncidentStage,
  type IncidentUpdate,
  type LinePoint,
  type RunEvent,
} from '@vr/core';
import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lte, max, notInArray, or } from 'drizzle-orm';
import type { Db } from './client';
import { demoClock, incidentUpdates, incidents, linePoints, newsItems, runEvents, sources } from './schema';

/**
 * Every read here takes `now` and never returns rows dated after it: scenario
 * rows are written ahead of time and become visible as the clock passes them.
 * Nor do they return a retracted incident, its updates or its run events.
 * With `scenarioOnly` they return only the rows of a scenario: a demo runs on
 * its own clock and must not mix with real news. With `skipOldNews` they leave
 * out the news that no list, run or notice of the last 24 h can need, so the
 * cost of a read does not grow with every article ever published.
 */

const DAY = 24 * 3_600_000;
/** No run is on the line this long after its service date, even one that is very late. */
const RUN_DAYS = 7;

/** Scenario incidents never expire. */
const notOldNews = (now: Date) => or(isNull(incidents.expiresAt), gte(incidents.expiresAt, new Date(now.getTime() - DAY)))!;

export type VisibleRunEvent = { id: string; trainCode: string; serviceDate: string; event: RunEvent };

export type RunEventFilter = { trainCode?: string; serviceDate?: string; since?: Date; scenarioOnly?: boolean; skipOldNews?: boolean };

type RunEventRow = typeof runEvents.$inferSelect;

function toRunEvent(r: RunEventRow): RunEvent {
  if (r.kind === 'delay') return { kind: 'delay', at: r.at, delayMin: r.delayMin ?? 0 };
  if (r.kind === 'stop') {
    return { kind: 'stop', at: r.at, incidentId: r.incidentId, expectedResumeAt: r.expectedResumeAt };
  }
  return { kind: 'resume', at: r.at };
}

export async function visibleRunEvents(db: Db, now: Date, filter: RunEventFilter = {}): Promise<VisibleRunEvent[]> {
  const retracted = db.select({ id: incidents.id }).from(incidents).where(isNotNull(incidents.retractedAt));
  const where = [lte(runEvents.at, now), or(isNull(runEvents.incidentId), notInArray(runEvents.incidentId, retracted))];
  if (filter.trainCode !== undefined) where.push(eq(runEvents.trainCode, filter.trainCode));
  if (filter.serviceDate !== undefined) where.push(eq(runEvents.serviceDate, filter.serviceDate));
  if (filter.since !== undefined) where.push(gt(runEvents.at, filter.since));
  if (filter.scenarioOnly) where.push(isNotNull(runEvents.scenarioId));
  if (filter.skipOldNews) where.push(or(isNull(runEvents.newsItemId), gte(runEvents.serviceDate, addDays(vnToday(now), -RUN_DAYS))));
  const rows = await db
    .select()
    .from(runEvents)
    .where(and(...where))
    .orderBy(asc(runEvents.at), asc(runEvents.id));
  return rows.map((r) => ({ id: r.id, trainCode: r.trainCode, serviceDate: r.serviceDate, event: toRunEvent(r) }));
}

/** Updates with the article each came from, if any. */
const selectUpdates = (db: Db) =>
  db
    .select({ u: incidentUpdates, source: { name: sources.name, url: newsItems.url, publishedAt: newsItems.publishedAt, dateOnly: newsItems.dateOnly } })
    .from(incidentUpdates)
    .leftJoin(newsItems, eq(newsItems.id, incidentUpdates.newsItemId))
    .leftJoin(sources, eq(sources.id, newsItems.sourceId));

type UpdateRow = Awaited<ReturnType<typeof selectUpdates>>[number];

function toUpdate({ u: r, source }: UpdateRow): IncidentUpdate {
  return {
    at: r.at,
    stage: r.stage,
    messageVi: r.messageVi,
    messageEn: r.messageEn,
    expectedClearAt: r.expectedClearAt,
    source:
      source?.name != null && source.url != null
        ? { name: source.name, url: source.url, publishedAt: source.publishedAt, dateOnly: source.dateOnly ?? false }
        : null,
  };
}

export async function visibleIncidents(db: Db, now: Date, opts: { id?: string; scenarioOnly?: boolean; skipOldNews?: boolean } = {}): Promise<Incident[]> {
  const where = [lte(incidents.announcedAt, now), isNull(incidents.retractedAt)];
  if (opts.id !== undefined) where.push(eq(incidents.id, opts.id));
  if (opts.scenarioOnly) where.push(isNotNull(incidents.scenarioId));
  if (opts.skipOldNews) where.push(notOldNews(now));
  const rows = await db
    .select()
    .from(incidents)
    .where(and(...where))
    .orderBy(asc(incidents.announcedAt), asc(incidents.id));
  if (rows.length === 0) return [];
  const updates = await selectUpdates(db)
    .where(
      and(
        inArray(
          incidentUpdates.incidentId,
          rows.map((r) => r.id),
        ),
        lte(incidentUpdates.at, now),
      ),
    )
    .orderBy(asc(incidentUpdates.at), asc(incidentUpdates.id));
  const byIncident = new Map<string, IncidentUpdate[]>();
  for (const row of updates) {
    const list = byIncident.get(row.u.incidentId) ?? [];
    list.push(toUpdate(row));
    byIncident.set(row.u.incidentId, list);
  }
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    km: r.kmM / 1000,
    kmEnd: r.kmEndM === null ? null : r.kmEndM / 1000,
    titleVi: r.titleVi,
    titleEn: r.titleEn,
    placeVi: r.placeVi,
    placeEn: r.placeEn,
    announcedAt: r.announcedAt,
    updates: byIncident.get(r.id) ?? [],
    origin: r.origin,
    expiresAt: r.expiresAt,
  }));
}

export async function visibleIncidentUpdates(
  db: Db,
  now: Date,
  opts: { since?: Date; scenarioOnly?: boolean; skipOldNews?: boolean } = {},
): Promise<{ id: string; incidentId: string; update: IncidentUpdate }[]> {
  const where = [lte(incidentUpdates.at, now), lte(incidents.announcedAt, now), isNull(incidents.retractedAt)];
  if (opts.since !== undefined) where.push(gt(incidentUpdates.at, opts.since));
  if (opts.scenarioOnly) where.push(isNotNull(incidents.scenarioId));
  if (opts.skipOldNews) where.push(notOldNews(now));
  const rows = await selectUpdates(db)
    .innerJoin(incidents, eq(incidents.id, incidentUpdates.incidentId))
    .where(and(...where))
    .orderBy(asc(incidentUpdates.at), asc(incidentUpdates.id));
  return rows.map((row) => ({ id: row.u.id, incidentId: row.u.incidentId, update: toUpdate(row) }));
}

// ------------------------------------------------------------------ writes

export type IncidentInput = {
  id: string;
  kind: IncidentKind;
  /** Line km; stored as whole metres. */
  km: number;
  kmEnd?: number | null;
  titleVi: string;
  titleEn: string;
  placeVi: string;
  placeEn: string;
  announcedAt: Date;
  scenarioId?: string | null;
};

export type IncidentUpdateInput = {
  id: string;
  incidentId: string;
  at: Date;
  stage: IncidentStage;
  messageVi: string;
  messageEn: string;
  expectedClearAt?: Date | null;
};

export type RunEventInput = {
  id: string;
  trainCode: string;
  serviceDate: string;
  at: Date;
  kind: 'delay' | 'stop' | 'resume';
  delayMin?: number | null;
  incidentId?: string | null;
  expectedResumeAt?: Date | null;
  scenarioId?: string | null;
};

const metres = (km: number): number => Math.round(km * 1000);

export async function insertIncident(db: Db, row: IncidentInput): Promise<void> {
  await db.insert(incidents).values({
    id: row.id,
    kind: row.kind,
    kmM: metres(row.km),
    kmEndM: row.kmEnd == null ? null : metres(row.kmEnd),
    titleVi: row.titleVi,
    titleEn: row.titleEn,
    placeVi: row.placeVi,
    placeEn: row.placeEn,
    announcedAt: row.announcedAt,
    scenarioId: row.scenarioId ?? null,
  });
}

export async function insertIncidentUpdates(db: Db, rows: IncidentUpdateInput[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(incidentUpdates).values(rows.map((r) => ({ ...r, expectedClearAt: r.expectedClearAt ?? null })));
}

export async function insertRunEvents(db: Db, rows: RunEventInput[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(runEvents).values(
    rows.map((r) => ({
      id: r.id,
      trainCode: r.trainCode,
      serviceDate: r.serviceDate,
      at: r.at,
      kind: r.kind,
      delayMin: r.delayMin ?? null,
      incidentId: r.incidentId ?? null,
      expectedResumeAt: r.expectedResumeAt ?? null,
      scenarioId: r.scenarioId ?? null,
    })),
  );
}

/** Deletes a scenario's run events and incidents (their updates cascade). */
export async function deleteScenarioRows(db: Db, scenarioId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(runEvents).where(eq(runEvents.scenarioId, scenarioId));
    await tx.delete(incidents).where(eq(incidents.scenarioId, scenarioId));
  });
}

// ------------------------------------------------------------------- clock

export type DemoClockState = { anchorReal: Date; anchorDemo: Date; speed: number };

export async function getDemoClock(db: Db): Promise<DemoClockState | null> {
  const [row] = await db.select().from(demoClock).where(eq(demoClock.id, 1));
  return row ? { anchorReal: row.anchorReal, anchorDemo: row.anchorDemo, speed: row.speed } : null;
}

/** `null` clears the demo clock (back to real time). */
export async function setDemoClock(db: Db, state: DemoClockState | null): Promise<void> {
  if (state === null) {
    await db.delete(demoClock).where(eq(demoClock.id, 1));
    return;
  }
  const values = { anchorReal: state.anchorReal, anchorDemo: state.anchorDemo, speed: state.speed };
  await db
    .insert(demoClock)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: demoClock.id, set: values });
}

// ------------------------------------------------------------------- epoch

/**
 * The scenario id of the feed rows stored, or null when none carries one.
 * The one read here that ignores `now`: the epoch changes as soon as a
 * scenario is written, before its first row is visible. At most one scenario
 * is expected; if several are stored, the greatest id wins.
 */
export async function storedScenarioId(db: Db): Promise<string | null> {
  const [a] = await db.select({ v: max(runEvents.scenarioId) }).from(runEvents).where(isNotNull(runEvents.scenarioId));
  const [b] = await db.select({ v: max(incidents.scenarioId) }).from(incidents).where(isNotNull(incidents.scenarioId));
  const ids = [a?.v, b?.v].filter((v): v is string => typeof v === 'string').sort();
  return ids.at(-1) ?? null;
}

// ------------------------------------------------------------------- track

/** The track of the main line. `listNetworkLines` has every line's. */
export async function listLinePoints(db: Db): Promise<LinePoint[]> {
  const rows = await db.select().from(linePoints).where(eq(linePoints.lineId, MAIN_LINE_ID)).orderBy(asc(linePoints.seq));
  return rows.map((r) => ({ lat: r.lat, lng: r.lng, km: r.km }));
}
