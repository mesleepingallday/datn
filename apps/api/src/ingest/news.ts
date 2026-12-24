import { createHash } from 'node:crypto';
import {
  candidateServiceDates,
  isOnLine,
  isValidLocalDate,
  runState,
  toInstant,
  vnToday,
  type NetworkStation,
  type Train,
} from '@vr/core';
import {
  newsRunEvents,
  pendingNews,
  publishNews,
  updateNewsItem,
  upsertNewsItem,
  type Db,
  type NewsDelay,
  type NewsItem,
} from '@vr/db';
import { LlmError, type LlmClient } from '../assistant/llm';
import { printable } from '../printable';
import { IngestHttpError, type FetchText } from './http';
import { extractIncident } from './news-extract';
import { gate, type IncidentDraft } from './news-gate';
import { isRailCandidate, parseArticle, parseRss, parseVrHome, type NewsEntry } from './news-parse';
import { verifyDraft } from './news-verify';
import { withSmallStations } from './places';
import type { Source } from './sources';

export type NewsMode = 'shadow' | 'on';

export type NewsSyncDeps = {
  db: Db;
  source: Source;
  fetchText: FetchText;
  llm: LlmClient;
  mode: NewsMode;
  /** Real time, never the demo clock. */
  now: () => Date;
  /** All stations of the North–South line, ordered by km. */
  line: NetworkStation[];
  /** The trains of that line: a delay of any other train is not published. */
  trains: Train[];
  /** Names of the stations that only other lines have. */
  otherStations: string[];
  /** Called right after each article that was published, with its instant. A failure is only logged. */
  onPublished?: (at: Date) => Promise<void>;
  /** Read between articles: true ends the sync early. */
  stopping?: () => boolean;
};

type Status = NewsItem['status'];

export type NewsSyncResult = {
  /** When each published article was published here: distinct, ascending. */
  publishedAt: Date[];
  /** How many of the articles that were waiting ended up in each status. */
  counts: Partial<Record<Status, number>>;
};

const MAX_AGE_MS = 12 * 3_600_000;
/** Article pages fetched per sync. */
const MAX_FETCHES = 10;
const MAX_LLM_CALLS = 10;
/** To extract and to verify. An article is started only when both fit. */
const CALLS_PER_ARTICLE = 2;
/** No new article is started after this. */
const MAX_SYNC_MS = 2 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_TITLE = 300;
const MAX_URL = 2_000;
const MAX_REASON = 200;
/** For every text and list that the model gave. No article text is stored. */
const MAX_QUOTE = 200;
const MAX_LIST = 10;

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
const idOf = (url: string): string => sha256(url).slice(0, 12);

/** At most `max` characters of `s`, in a form that the database takes. */
const short = (s: string, max: number): string => [...printable(s)].slice(0, max).join('');

/** `value` with long texts and lists cut. */
function bounded(value: unknown): unknown {
  if (typeof value === 'string') return short(value, MAX_QUOTE);
  if (Array.isArray(value)) return value.slice(0, MAX_LIST).map(bounded);
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, bounded(v)]));
  return value;
}

/** The provider refused or did not answer; asking about another article now would not help. */
const isLlmDown = (err: unknown): boolean => err instanceof LlmError && err.code !== 'BAD_RESPONSE';

function reasonOf(err: unknown): string {
  if (err instanceof LlmError) return `llm:${err.code}`;
  if (err instanceof IngestHttpError) return `fetch:${err.code}`;
  return short(`error: ${err instanceof Error ? err.message : String(err)}`, MAX_REASON);
}

/** The instant for a `DD/MM/YYYY` date without a time: now when it is today, else the end of that day. */
export function vrPublishedAt(date: string | null, now: Date): Date | null {
  const day = date?.split('/').reverse().join('-') ?? '';
  if (!isValidLocalDate(day)) return null;
  return day === vnToday(now) ? now : toInstant(day, 0, 23 * 60 + 59);
}

function readEntries(source: Source, text: string): NewsEntry[] {
  if (source.kind !== 'html') return parseRss(text);
  const entries = parseVrHome(text);
  if (entries.length === 0) throw new Error(`${source.id}: no news links on the page`);
  return entries;
}

/**
 * The delays for which it is clear which run the article means: exactly one
 * run of the train can be under way, also when it has the reported delay, and
 * that run is on the line.
 */
async function runsFor(deps: NewsSyncDeps, delays: IncidentDraft['delays'], now: Date): Promise<NewsDelay[]> {
  const runs: NewsDelay[] = [];
  for (const { trainCode, delayMin } of delays) {
    const train = deps.trains.find((t) => t.code === trainCode);
    if (!train) continue;
    const reports = await newsRunEvents(deps.db, trainCode, now);
    const underWay = candidateServiceDates(train, now).flatMap((serviceDate) => {
      const events = reports.filter((r) => r.serviceDate === serviceDate).map((r) => r.event);
      const state = runState({ train, serviceDate, line: deps.line, events }, now);
      const departAt = state.stops[0]!.scheduledAt.getTime();
      const arriveAt = state.stops.at(-1)!.scheduledAt.getTime() + delayMin * 60_000;
      const onLine = isOnLine(state);
      return onLine || (departAt <= now.getTime() && now.getTime() <= arriveAt) ? [{ serviceDate, onLine }] : [];
    });
    const [run] = underWay;
    if (run?.onLine && underWay.length === 1) runs.push({ trainCode, serviceDate: run.serviceDate, delayMin });
  }
  return runs;
}

/**
 * Reads the source, stores its railway articles and processes those that wait,
 * new ones before those that failed, each oldest first. An article that fails is
 * tried again by the next syncs; it never stops the others. Throws when the source itself cannot be read.
 */
export async function syncNews(deps: NewsSyncDeps): Promise<NewsSyncResult> {
  const { db, source, fetchText, llm, mode, now, line, trains, otherStations, onPublished, stopping = () => false } = deps;
  const startedAt = now().getTime();
  const dateOnly = source.kind === 'html';
  const trainCodes = new Set(trains.map((t) => t.code));
  const places = withSmallStations(line);

  const entries = readEntries(source, await fetchText(source.url, source.hosts)).filter(isRailCandidate);
  for (const { url, title, summary, publishedAt } of entries) {
    if (url.length > MAX_URL) continue;
    const id = idOf(url);
    try {
      await upsertNewsItem(db, {
        id,
        sourceId: source.id,
        url,
        title: short(title, MAX_TITLE),
        publishedAt,
        dateOnly,
        contentHash: sha256(`${title}\n${summary}`),
        firstSeenAt: now(),
      });
    } catch (err) {
      console.error(`Ingestion: could not store news item ${id} of ${source.id}`, err);
    }
  }

  const publishedAt: Date[] = [];
  let fetches = 0;
  let calls = 0;
  let llmDown = false;

  /** Gives the item's new status, or `pending` when it was not its turn. Throws when it has to be tried again. */
  async function handle(item: NewsItem): Promise<Status> {
    const finish = async (status: Status, reason: string | null, published: Date | null, extraction?: unknown): Promise<Status> => {
      const processedAt = now();
      await updateNewsItem(db, item.id, { status, reason, publishedAt: published, processedAt, ...(extraction ? { extraction } : {}) });
      return status;
    };
    const isOld = (published: Date) => now().getTime() - published.getTime() > MAX_AGE_MS;

    if (!dateOnly && !item.publishedAt) return finish('rejected', 'no_date', null);
    // Also ends the wait of an article that could not be processed.
    if (isOld(item.publishedAt ?? item.firstSeenAt)) return finish('rejected', 'stale', item.publishedAt);
    if (llmDown || fetches >= MAX_FETCHES || calls + CALLS_PER_ARTICLE > MAX_LLM_CALLS) return 'pending';

    fetches++;
    const article = parseArticle(await fetchText(item.url, source.hosts));
    const published = dateOnly ? vrPublishedAt(article.date, now()) : item.publishedAt;
    if (!published) return finish('rejected', 'no_date', null);
    if (isOld(published)) return finish('rejected', 'stale', published);

    // From the title alone, the model could only guess.
    if (!article.text.trim()) throw new Error('no article text');
    const read = { title: item.title, text: article.text, publishedAt: published };
    calls++;
    const extraction = await extractIncident(llm, read);
    const verdict = gate({
      extraction,
      articleText: `${item.title}\n${article.text}`,
      publishedAt: published,
      dateOnly,
      now: now(),
      line: places,
      trainCodes,
      otherStations,
    });
    if (!verdict.ok) return finish('rejected', verdict.reason, published, bounded(extraction));
    if (stopping()) return 'pending';
    calls++;
    const { confirmed, failed, delaysConfirmed } = await verifyDraft(llm, { ...read, now: now(), draft: verdict.draft, trainCodes });
    // Kept as published: `extraction.trains` still shows the delays that were dropped.
    const draft = delaysConfirmed ? verdict.draft : { ...verdict.draft, delays: [] };
    const kept = bounded({ ...extraction, draft });
    if (!confirmed) return finish('rejected', `not_confirmed:${failed.join(',')}`, published, kept);
    if (mode === 'shadow') return finish('shadow', null, published, kept);

    // Two articles at one instant would share their notices.
    const at = new Date(Math.max(now().getTime(), (publishedAt.at(-1)?.getTime() ?? 0) + 1));
    const runs = await runsFor(deps, draft.delays, at);
    // Before publishing: a failure afterwards would have the article handled twice.
    await updateNewsItem(db, item.id, { extraction: kept });
    const result = await publishNews(db, { newsItemId: item.id, draft, runs, publishedAt: published, now: at });
    if (result.action === 'ignored') return finish('rejected', `merged_ignored:${result.why}`, published);
    publishedAt.push(at);
    try {
      await onPublished?.(at);
    } catch (err) {
      console.error(`Ingestion: could not send the notices of news item ${item.id}`, err);
    }
    return 'published';
  }

  async function retryLater(item: NewsItem, err: unknown): Promise<Status> {
    // The model being out of reach says nothing about the article.
    const attempts = item.attempts + (isLlmDown(err) ? 0 : 1);
    const status = attempts >= MAX_ATTEMPTS ? 'failed' : 'pending';
    try {
      await updateNewsItem(db, item.id, { status, attempts, reason: reasonOf(err), processedAt: now() });
    } catch (cause) {
      console.error(`Ingestion: could not store the failure of news item ${item.id}`, cause);
    }
    return status;
  }

  // Those that failed before come last: one that always fails must not hold up the others.
  const failedBefore = (item: NewsItem) => Number(item.reason !== null);
  // Articles without a time tie: the page lists the newest first.
  const position = new Map(entries.map((e, i) => [idOf(e.url), i]));
  const timeOf = (item: NewsItem) => (item.publishedAt ?? item.firstSeenAt).getTime();
  const waiting = (await pendingNews(db, source.id)).sort(
    (a, b) =>
      failedBefore(a) - failedBefore(b) ||
      (dateOnly ? 0 : timeOf(a) - timeOf(b)) ||
      (position.get(b.id) ?? Infinity) - (position.get(a.id) ?? Infinity) ||
      0,
  );

  const counts: NewsSyncResult['counts'] = {};
  for (const item of waiting) {
    const outOfTime = now().getTime() - startedAt >= MAX_SYNC_MS;
    let status: Status = 'pending';
    try {
      if (!outOfTime && !stopping()) status = await handle(item);
    } catch (err) {
      if (isLlmDown(err)) llmDown = true;
      status = await retryLater(item, err);
    }
    counts[status] = (counts[status] ?? 0) + 1;
  }
  return { publishedAt, counts };
}
