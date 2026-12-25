import { createHash, randomUUID } from 'node:crypto';
import { INCIDENT_STAGES, vnToday, type Incident, type IncidentKind, type IncidentStage, type LocalDate, type RunEvent } from '@vr/core';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import type { Db, Tx } from './client';
import { incidents, incidentUpdates, newsItems, runEvents, sources } from './schema';

/** News articles and the incidents published from them, with no human review. */

export type NewsItem = typeof newsItems.$inferSelect;

/** What an article says about an incident, as the checks accepted it. */
export type NewsDraft = Pick<Incident, 'kind' | 'km' | 'kmEnd' | 'placeVi' | 'placeEn'> & {
  stage: IncidentStage;
  /** The section is only the way to the next stations around the one that the article names. */
  oneStation?: true;
  /** The Vietnam day on which trains passed again, by the text of the article; null when that is not known. */
  reopenedOn: LocalDate | null;
};

export type NewsDelay = { trainCode: string; serviceDate: LocalDate; delayMin: number };

/** Why an accepted article changed nothing. `other_event`: a reopening that is not surely that of the closed line near it. */
export type IgnoredWhy = 'retracted' | 'older' | 'earlier_stage' | 'already_over' | 'repeat' | 'other_event';

export type PublishResult =
  | { action: 'created' | 'updated'; incidentId: string }
  /** `incidentId`: the incident that made it so, if there is one. */
  | { action: 'ignored'; incidentId: string | null; why: IgnoredWhy };

/** The kinds as the app names them (`incident.kind` in its i18n files). */
export const KIND_NAMES: Record<IncidentKind, { vi: string; en: string }> = {
  heavy_rain: { vi: 'Mưa lớn', en: 'Heavy rain' },
  flooding: { vi: 'Ngập lụt', en: 'Flooding' },
  fallen_tree: { vi: 'Cây đổ', en: 'Fallen tree' },
  landslide: { vi: 'Sạt lở', en: 'Landslide' },
  technical: { vi: 'Sự cố kỹ thuật', en: 'Technical fault' },
  other: { vi: 'Sự cố khác', en: 'Other incident' },
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Reports at most this far apart are about one incident. */
const MERGE_M = 5_000;
/** Two km markers at most this far apart are one place. */
const SAME_KM_M = 1_000;
/** Once an incident has been reopened or normal this long, news of an earlier stage is a new incident. */
const OVER_MS = 6 * HOUR;

const hash8 = (...parts: unknown[]): string => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 8);

// --------------------------------------------------------------- articles

/**
 * Stores an article to be processed. A known one goes back to pending when its
 * content changed, unless its incident was retracted: an edit must not undo that.
 * One without a time from the source then counts as first seen at the edit, so
 * that its age is that of the text to be read.
 */
export async function upsertNewsItem(
  db: Db,
  item: Pick<NewsItem, 'id' | 'sourceId' | 'url' | 'title' | 'publishedAt' | 'dateOnly' | 'contentHash' | 'firstSeenAt'>,
): Promise<void> {
  const { title, publishedAt, contentHash } = item;
  await db
    .insert(newsItems)
    .values({ ...item, status: 'pending' })
    .onConflictDoUpdate({
      target: newsItems.id,
      set: {
        title,
        publishedAt,
        contentHash,
        ...(publishedAt === null ? { firstSeenAt: item.firstSeenAt } : {}),
        status: 'pending',
        attempts: 0,
        reason: null,
        extraction: null,
        processedAt: null,
      },
      setWhere: sql`${newsItems.contentHash} is distinct from ${contentHash} and not exists (
        select 1 from ${incidents} where ${incidents.id} = ${newsItems.incidentId} and ${incidents.retractedAt} is not null
      )`,
    });
}

/** The source's articles that still have to be processed, oldest first. */
export async function pendingNews(db: Db, sourceId: string): Promise<NewsItem[]> {
  return db
    .select()
    .from(newsItems)
    .where(and(eq(newsItems.sourceId, sourceId), eq(newsItems.status, 'pending')))
    .orderBy(asc(sql`coalesce(${newsItems.publishedAt}, ${newsItems.firstSeenAt})`), asc(newsItems.id));
}

export async function updateNewsItem(
  db: Db,
  id: string,
  patch: Partial<Pick<NewsItem, 'status' | 'reason' | 'extraction' | 'attempts' | 'publishedAt' | 'processedAt'>>,
): Promise<void> {
  await db.update(newsItems).set(patch).where(eq(newsItems.id, id));
}

/** The `limit` articles handled last, and every article behind an incident still shown. Newest first. */
export async function recentNews(db: Db, limit: number, now: Date) {
  const { id, title, status, reason, incidentId, publishedAt, firstSeenAt } = newsItems;
  const handledAt = sql`coalesce(${newsItems.processedAt}, ${firstSeenAt})`;
  const latest = await db.select({ id }).from(newsItems).orderBy(desc(handledAt), desc(id)).limit(limit);
  return db
    .select({ id, source: sources.name, title, status, reason, incidentId, publishedAt, firstSeenAt })
    .from(newsItems)
    .innerJoin(sources, eq(sources.id, newsItems.sourceId))
    .leftJoin(incidents, eq(incidents.id, incidentId))
    .where(or(inArray(id, latest.map((n) => n.id)), and(isNull(incidents.retractedAt), gt(incidents.expiresAt, now))))
    .orderBy(desc(handledAt), desc(id));
}

// -------------------------------------------------------------- incidents

/** A point or section of the line, in metres. */
type Section = { kmM: number; kmEndM: number | null };
const toM = (km: number): number => Math.round(km * 1000);

/** Metres between two sections; 0 when they touch or overlap. */
function gapM(a: Section, b: Section): number {
  return Math.max(0, a.kmM - (b.kmEndM ?? b.kmM), b.kmM - (a.kmEndM ?? a.kmM));
}

const rank = (stage: IncidentStage): number => INCIDENT_STAGES.indexOf(stage);
const isOpen = (stage: IncidentStage): boolean => rank(stage) >= rank('reopened');

/** The model may take one of these for another, and one of the rest (a derailment, a collision) for another. */
const BY_NATURE: ReadonlySet<IncidentKind> = new Set(['heavy_rain', 'flooding', 'landslide', 'fallen_tree']);

const isSameGroup = (a: IncidentKind, b: IncidentKind): boolean => BY_NATURE.has(a) === BY_NATURE.has(b);

/** What one article says is wrong, and where. `isSpot`: at one km or around one station, not on a longer section. */
type Report = { kind: IncidentKind; section: Section; isSpot: boolean };

const reportOf = ({ kind, km, kmEnd, oneStation }: Pick<NewsDraft, 'kind' | 'km' | 'kmEnd' | 'oneStation'>): Report => ({
  kind,
  section: { kmM: toM(km), kmEndM: kmEnd === null ? null : toM(kmEnd) },
  isSpot: kmEnd === null || oneStation === true,
});

/** The report in the `extraction` of an article; null when it cannot be read. */
function storedReport(extraction: unknown): Report | null {
  const draft = (extraction as { draft?: Partial<NewsDraft> | null } | null)?.draft;
  if (!draft?.kind || typeof draft.km !== 'number' || (draft.kmEnd !== null && typeof draft.kmEnd !== 'number')) return null;
  return reportOf({ ...draft, kind: draft.kind, km: draft.km, kmEnd: draft.kmEnd });
}

/** Whether what was reported is over when `opening` is: the same group of kinds, and in its place. */
function endsWith(report: Report | null, opening: Report): boolean {
  if (!report || !isSameGroup(report.kind, opening.kind)) return false;
  if (report.isSpot) return gapM(report.section, opening.section) <= MERGE_M;
  const [a, b] = [opening.section, report.section];
  return !opening.isSpot && a.kmM - MERGE_M <= b.kmM && b.kmEndM! <= a.kmEndM! + MERGE_M;
}

type Match = {
  id: string;
  kind: IncidentKind;
  section: Section;
  /** The incident as it is stored, and as each of its articles tells it. */
  reports: (Report | null)[];
  gap: number;
  /** Whether any of `reports` is in reach, which may be far from the incident's own place. */
  isReported: boolean;
  announcedAt: Date;
  stage: IncidentStage;
  /** When that stage was first reported. */
  stageAt: Date;
  /** When the newest other article attached to it was published. Those with only a date do not count. */
  latestArticleAt: Date | null;
};

/** The news incidents that have not expired, in or out of reach of `section`: those not back to normal first, then nearest, then newest. */
async function liveIncidents(tx: Tx, section: Section, newsItemId: string, now: Date): Promise<Match[]> {
  const rows = await tx
    .select()
    .from(incidents)
    .where(and(eq(incidents.origin, 'news'), isNull(incidents.retractedAt), gt(incidents.expiresAt, now)));
  const matches: Match[] = [];
  for (const { id, kind, kmM, kmEndM, announcedAt } of rows) {
    const place: Section = { kmM, kmEndM };
    const updates = await tx
      .select({ stage: incidentUpdates.stage, at: incidentUpdates.at, extraction: newsItems.extraction })
      .from(incidentUpdates)
      .leftJoin(newsItems, eq(newsItems.id, incidentUpdates.newsItemId))
      .where(eq(incidentUpdates.incidentId, id))
      .orderBy(asc(incidentUpdates.at));
    const told = updates.map((u) => storedReport(u.extraction));
    // The article that created the incident knows whether its section is that around one station.
    const first = told[0];
    const isSpot = kmEndM === null || (first?.isSpot === true && first.section.kmM === kmM && first.section.kmEndM === kmEndM);
    const articles = await tx
      .select({ publishedAt: newsItems.publishedAt })
      .from(newsItems)
      .where(and(eq(newsItems.incidentId, id), ne(newsItems.id, newsItemId), eq(newsItems.dateOnly, false), isNotNull(newsItems.publishedAt)))
      .orderBy(desc(newsItems.publishedAt))
      .limit(1);
    const reports = [{ kind, section: place, isSpot }, ...told];
    // Stages only move forward, so the furthest is the current one.
    const stage = INCIDENT_STAGES[Math.max(0, ...updates.map((u) => rank(u.stage)))]!;
    matches.push({
      id,
      kind,
      section: place,
      reports,
      gap: gapM(place, section),
      isReported: reports.some((r) => r !== null && gapM(r.section, section) <= MERGE_M),
      announcedAt,
      stage,
      stageAt: updates.find((u) => u.stage === stage)?.at ?? announcedAt,
      latestArticleAt: articles[0]?.publishedAt ?? null,
    });
  }
  const isNormal = (m: Match) => Number(m.stage === 'normal');
  return matches.sort((a, b) => isNormal(a) - isNormal(b) || a.gap - b.gap || b.announcedAt.getTime() - a.announcedAt.getTime());
}

/**
 * The incident of `reach` that takes the news of a line open again. A wrong
 * "open again" does the most harm, so a closed one only when it is alone there,
 * or alone at the very km of the news; when all that was reported of it is over;
 * and when it was not announced after `reopenedOn`. Else the nearest that is
 * already open.
 */
function reopenedOne(reach: Match[], opening: Report, reopenedOn: LocalDate | null, dateOnly: boolean): Match | undefined {
  const kmsOf = (m: Match) => m.reports.flatMap((r) => (r && r.section.kmEndM === null ? [r.section.kmM] : []));
  const isAtKm = (m: Match) => opening.section.kmEndM === null && kmsOf(m).some((kmM) => Math.abs(kmM - opening.section.kmM) <= SAME_KM_M);
  const [meant, ...others] = reach.length === 1 ? reach : reach.filter(isAtKm);
  if (meant && others.length === 0 && !isOpen(meant.stage) && reopenedOn !== null) {
    const announcedOn = vnToday(meant.announcedAt);
    // Without a time of day, the news may be from before an announcement of the same day.
    const isSince = dateOnly ? reopenedOn > announcedOn : reopenedOn >= announcedOn;
    // Reports of two places are two events, and the news is the end of one.
    const kms = kmsOf(meant);
    const isOnePlace = kms.length === 0 || Math.max(...kms) - Math.min(...kms) <= SAME_KM_M;
    if (isSince && isOnePlace && meant.reports.every((report) => endsWith(report, opening))) return meant;
  }
  const [nearest] = reach.filter((m) => isOpen(m.stage)).sort((a, b) => a.gap - b.gap);
  return nearest && isSameGroup(nearest.kind, opening.kind) ? nearest : undefined;
}

/** The incident whose retraction forbids publishing this article, if any. */
async function retractedFor(tx: Tx, section: Section, incidentId: string | null, now: Date) {
  const rows = await tx.select().from(incidents).where(and(eq(incidents.origin, 'news'), isNotNull(incidents.retractedAt)));
  return {
    own: rows.find((r) => r.id === incidentId)?.id ?? null,
    near: rows.find((r) => now.getTime() - r.retractedAt!.getTime() < DAY && gapM(r, section) <= MERGE_M)?.id ?? null,
  };
}

/** The runs whose last reported delay is not already the one given. */
async function newDelays(tx: Tx, runs: readonly NewsDelay[]): Promise<NewsDelay[]> {
  const fresh: NewsDelay[] = [];
  for (const run of runs) {
    const [last] = await tx
      .select({ delayMin: runEvents.delayMin })
      .from(runEvents)
      .where(
        and(
          isNotNull(runEvents.newsItemId),
          eq(runEvents.kind, 'delay'),
          eq(runEvents.trainCode, run.trainCode),
          eq(runEvents.serviceDate, run.serviceDate),
        ),
      )
      .orderBy(desc(runEvents.at))
      .limit(1);
    if (last?.delayMin !== run.delayMin) fresh.push(run);
  }
  return fresh;
}

/**
 * Publishes what a stored article says: a new incident, or an update of the
 * one already reported at that place (`reopenedOne` for a line open again).
 * Its texts come from fixed templates, the source's name and the article's
 * title. Everything is dated `now`, when the system learned it. Writes all or
 * nothing; when it ignores the article it writes nothing.
 */
export async function publishNews(
  db: Db,
  input: { newsItemId: string; draft: NewsDraft; runs: readonly NewsDelay[]; publishedAt: Date; now: Date },
): Promise<PublishResult> {
  const { newsItemId, draft, publishedAt, now } = input;
  const report = reportOf(draft);
  const { section } = report;
  const ignored = (why: IgnoredWhy, incidentId: string | null): PublishResult => ({ action: 'ignored', incidentId, why });

  return db.transaction(async (tx): Promise<PublishResult> => {
    const [article] = await tx
      .select({ title: newsItems.title, dateOnly: newsItems.dateOnly, source: sources.name, incidentId: newsItems.incidentId })
      .from(newsItems)
      .innerJoin(sources, eq(sources.id, newsItems.sourceId))
      .where(eq(newsItems.id, newsItemId));
    if (!article) throw new Error(`Unknown news item: ${newsItemId}`);

    const retracted = await retractedFor(tx, section, article.incidentId, now);
    if (retracted.own) return ignored('retracted', retracted.own);

    const isEarlier = (m: Match) => rank(draft.stage) < rank(m.stage);
    /** Finished, so that this article must be about something new. */
    const isOver = (m: Match) =>
      isEarlier(m) && isOpen(m.stage) && now.getTime() - m.stageAt.getTime() > OVER_MS;
    const live = await liveIncidents(tx, section, newsItemId, now);
    // An edited article does not start again what it, or a later one, has already reported open there.
    const own = live.find((m) => m.id === article.incidentId);
    if (own && own.gap <= MERGE_M && isOpen(own.stage) && isEarlier(own)) return ignored('earlier_stage', own.id);
    const matches = live.filter((m) => m.gap <= MERGE_M || (isOpen(draft.stage) && m.isReported));
    const match = isOpen(draft.stage) ? reopenedOne(matches, report, draft.reopenedOn, article.dateOnly) : matches.find((m) => !isOver(m));
    if (!match && isOpen(draft.stage) && matches.length > 0) return ignored('other_event', matches[0]!.id);

    const isOlder = (m: Match) => !article.dateOnly && m.latestArticleAt !== null && publishedAt < m.latestArticleAt;
    const older = (match ? [match] : matches).find(isOlder);
    if (older) return ignored('older', older.id);
    if (match && isEarlier(match)) return ignored('earlier_stage', match.id);
    if (!match && retracted.near) return ignored('retracted', retracted.near);
    if (!match && isOpen(draft.stage)) return ignored('already_over', null);

    const incidentId = match?.id ?? `news-${randomUUID().slice(0, 8)}`;
    const updateId = `news-${newsItemId}-${hash8(incidentId, draft.stage, article.title)}`;
    const [known] = await tx.select({ id: incidentUpdates.id }).from(incidentUpdates).where(eq(incidentUpdates.id, updateId));
    const delays = await newDelays(tx, input.runs);
    if (known && delays.length === 0) return ignored('repeat', incidentId);

    const expiresAt = new Date(now.getTime() + DAY);
    if (match) await tx.update(incidents).set({ expiresAt }).where(eq(incidents.id, incidentId));
    else {
      const kind = KIND_NAMES[draft.kind];
      await tx.insert(incidents).values({
        id: incidentId,
        kind: draft.kind,
        ...section,
        titleVi: `${kind.vi}, ${draft.placeVi}`,
        titleEn: `${kind.en}, ${draft.placeEn}`,
        placeVi: draft.placeVi,
        placeEn: draft.placeEn,
        announcedAt: now,
        origin: 'news',
        expiresAt,
      });
    }
    if (!known) {
      await tx.insert(incidentUpdates).values({
        id: updateId,
        incidentId,
        at: now,
        stage: draft.stage,
        messageVi: `Theo ${article.source}: ${article.title}`,
        messageEn: `According to ${article.source} (in Vietnamese): ${article.title}`,
        newsItemId,
      });
    }
    for (const { trainCode, serviceDate, delayMin } of delays) {
      await tx.insert(runEvents).values({
        id: `news-${newsItemId}-${hash8(trainCode, serviceDate, delayMin, now)}`,
        trainCode,
        serviceDate,
        at: now,
        kind: 'delay',
        delayMin,
        incidentId,
        newsItemId,
      });
    }
    await tx
      .update(newsItems)
      .set({ status: 'published', reason: null, incidentId, publishedAt, processedAt: now })
      .where(eq(newsItems.id, newsItemId));
    return { action: match ? 'updated' : 'created', incidentId };
  });
}

/** Withdraws a news incident and the delays reported with it. False when there is none with this id to withdraw. */
export async function retractIncident(db: Db, incidentId: string, now: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(incidents)
      .set({ retractedAt: now })
      .where(and(eq(incidents.id, incidentId), eq(incidents.origin, 'news'), isNull(incidents.retractedAt)))
      .returning({ id: incidents.id });
    if (rows.length === 0) return false;
    await tx.delete(runEvents).where(eq(runEvents.incidentId, incidentId));
    return true;
  });
}

/** The delays that news reported for a train up to `now`, without the rows of a scenario. */
export async function newsRunEvents(db: Db, trainCode: string, now: Date): Promise<{ serviceDate: LocalDate; event: RunEvent }[]> {
  const rows = await db
    .select()
    .from(runEvents)
    .where(and(isNotNull(runEvents.newsItemId), eq(runEvents.kind, 'delay'), eq(runEvents.trainCode, trainCode), lte(runEvents.at, now)))
    .orderBy(asc(runEvents.at));
  return rows.map((r) => ({ serviceDate: r.serviceDate, event: { kind: 'delay', at: r.at, delayMin: r.delayMin ?? 0 } }));
}
