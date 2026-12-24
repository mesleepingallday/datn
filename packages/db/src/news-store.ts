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
  /** The Vietnam day on which trains passed again, when the article names it. */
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

/** Whether `a` covers `b`, give or take `MERGE_M` at each end. */
const covers = (a: Section, b: Section): boolean => a.kmM - MERGE_M <= b.kmM && (b.kmEndM ?? b.kmM) <= (a.kmEndM ?? a.kmM) + MERGE_M;

const rank = (stage: IncidentStage): number => INCIDENT_STAGES.indexOf(stage);
const isOpen = (stage: IncidentStage): boolean => rank(stage) >= rank('reopened');

/** The model may take one of these for another, and one of the rest (a derailment, a collision) for another. */
const BY_NATURE: ReadonlySet<IncidentKind> = new Set(['heavy_rain', 'flooding', 'landslide', 'fallen_tree']);

type Match = {
  id: string;
  kind: IncidentKind;
  section: Section;
  /** Closed between two stations or over a range of km, not at one point or around one station. */
  isLong: boolean;
  gap: number;
  announcedAt: Date;
  stage: IncidentStage;
  /** When that stage was first reported. */
  stageAt: Date;
  /** When the newest other article attached to it was published. Those with only a date do not count. */
  latestArticleAt: Date | null;
};

/** Whether the draft of an article (its `extraction`) says that `section` is the one around a single station. */
function isAroundStation(extraction: unknown, section: Section): boolean {
  const draft = (extraction as { draft?: { km: number; kmEnd: number | null; oneStation?: true } } | null)?.draft;
  return draft?.oneStation === true && draft.kmEnd !== null && toM(draft.km) === section.kmM && toM(draft.kmEnd) === section.kmEndM;
}

/** The news incidents at the place of `section` that have not expired: those not back to normal first, then nearest, then newest. */
async function matchesAt(tx: Tx, section: Section, newsItemId: string, now: Date): Promise<Match[]> {
  const rows = await tx
    .select()
    .from(incidents)
    .where(and(eq(incidents.origin, 'news'), isNull(incidents.retractedAt), gt(incidents.expiresAt, now)));
  const near = rows.filter((r) => gapM(r, section) <= MERGE_M);
  const matches: Match[] = [];
  for (const { id, kind, kmM, kmEndM, announcedAt } of near) {
    const place: Section = { kmM, kmEndM };
    const attached = await tx.select({ extraction: newsItems.extraction }).from(newsItems).where(eq(newsItems.incidentId, id));
    const updates = await tx.select().from(incidentUpdates).where(eq(incidentUpdates.incidentId, id)).orderBy(asc(incidentUpdates.at));
    const articles = await tx
      .select({ publishedAt: newsItems.publishedAt })
      .from(newsItems)
      .where(and(eq(newsItems.incidentId, id), ne(newsItems.id, newsItemId), eq(newsItems.dateOnly, false), isNotNull(newsItems.publishedAt)))
      .orderBy(desc(newsItems.publishedAt))
      .limit(1);
    // Stages only move forward, so the furthest is the current one.
    const stage = INCIDENT_STAGES[Math.max(0, ...updates.map((u) => rank(u.stage)))]!;
    matches.push({
      id,
      kind,
      section: place,
      isLong: kmEndM !== null && !attached.some((a) => isAroundStation(a.extraction, place)),
      gap: gapM(place, section),
      announcedAt,
      stage,
      stageAt: updates.find((u) => u.stage === stage)?.at ?? announcedAt,
      latestArticleAt: articles[0]?.publishedAt ?? null,
    });
  }
  const isNormal = (m: Match) => Number(m.stage === 'normal');
  return matches.sort((a, b) => isNormal(a) - isNormal(b) || a.gap - b.gap || b.announcedAt.getTime() - a.announcedAt.getTime());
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
 * one already reported at that place. A reopening opens only the one incident
 * that it can be about: of its kind, in its place, and not announced on a later
 * day. Its texts come from fixed templates, the source's name and the article's
 * title. Everything is dated `now`, when the system learned it. Writes all or
 * nothing; when it ignores the article it writes nothing.
 */
export async function publishNews(
  db: Db,
  input: { newsItemId: string; draft: NewsDraft; runs: readonly NewsDelay[]; publishedAt: Date; now: Date },
): Promise<PublishResult> {
  const { newsItemId, draft, publishedAt, now } = input;
  const section: Section = { kmM: toM(draft.km), kmEndM: draft.kmEnd === null ? null : toM(draft.kmEnd) };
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
    /** Trains passed again on this day at the latest. */
    const reopenedOn = draft.reopenedOn ?? vnToday(publishedAt);
    /** Whether the reopening told may be that of this closed line. */
    const mayOpen = (m: Match): boolean => {
      const announcedOn = vnToday(m.announcedAt);
      // The checks accept no time of day from an article with only a date, so on the same day it may be the older news.
      const isSince = article.dateOnly ? reopenedOn > announcedOn : reopenedOn >= announcedOn;
      return isSince && BY_NATURE.has(draft.kind) === BY_NATURE.has(m.kind) && (!m.isLong || covers(section, m.section));
    };
    let matches = await matchesAt(tx, section, newsItemId, now);
    if (isOpen(draft.stage)) {
      // A wrong "open again" does the most harm: only one line may be meant, else none is opened.
      const closed = matches.filter((m) => !isOpen(m.stage));
      // A late report of a line opened in the last hours fits a closed one beside it too. A long section is told apart by its length.
      const isJustOpened = (m: Match) => isOpen(m.stage) && now.getTime() - m.stageAt.getTime() <= OVER_MS && mayOpen(m);
      const meant = closed.filter((m) => mayOpen(m) && (m.isLong || !matches.some(isJustOpened)));
      matches = meant.length === 1 ? meant : matches.filter((m) => isOpen(m.stage));
      if (closed.length > 0 && matches.length === 0) return ignored('other_event', closed[0]!.id);
    }
    const match = matches.find((m) => !isOver(m));

    const isOlder = (m: Match) => !article.dateOnly && m.latestArticleAt !== null && publishedAt < m.latestArticleAt;
    const older = (match ? [match] : matches).find(isOlder);
    if (older) return ignored('older', older.id);
    if (match && isEarlier(match)) return ignored('earlier_stage', match.id);
    if (!match && retracted.near) return ignored('retracted', retracted.near);
    if (!match && isOpen(draft.stage)) return ignored('already_over', matches[0]?.id ?? null);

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
