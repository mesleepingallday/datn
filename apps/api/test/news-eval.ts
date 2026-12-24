/**
 * The accuracy set of the news agent (data/eval/news/cases.json): reading it,
 * running the agent's three steps over it, and scoring the answers. Used by
 * news-eval.live.test.ts with the real model and by news-eval.test.ts without.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INCIDENT_STAGES, kmLabel, type IncidentStage } from '@vr/core';
import { createDb, migrate, readCurated, seedDataset } from '@vr/db';
import { z } from 'zod';
import { LlmError, type LlmClient } from '../src/assistant/llm';
import type { FetchText } from '../src/ingest/http';
import { extractIncident, type Extraction } from '../src/ingest/news-extract';
import { gate, type IncidentDraft } from '../src/ingest/news-gate';
import type { Article } from '../src/ingest/news-llm';
import { parseArticle } from '../src/ingest/news-parse';
import { verifyDraft } from '../src/ingest/news-verify';
import { SOURCES } from '../src/ingest/sources';
import { withSmallStations, type LinePlace } from '../src/ingest/places';
import { loadMainLine } from '../src/live/main-line';

const at = (path: string): string => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const readJson = (path: string): unknown => JSON.parse(readFileSync(at(path), 'utf8'));

/** Both are git-ignored: the repository is public and holds no full article. */
export const PAGES_DIR = at('data/eval/news/pages');
export const RESULTS_DIR = at('data/eval/news/results');

// ---- the cases ----

export const MAX_EXCERPT = 400;

const stage = z.enum(INCIDENT_STAGES as [IncidentStage, ...IncidentStage[]]);
const id = z.string().regex(/^[a-z0-9-]+$/);
const rejected = z.strictObject({
  publish: z.literal(false),
  why: z.enum(['trial', 'retrospective', 'metro', 'other_line', 'accident_no_delay', 'tickets', 'drill', 'statistics_or_plan', 'near_miss']),
});
const incident = z.strictObject({
  publish: z.literal(true),
  kind: z.enum(['heavy_rain', 'flooding', 'fallen_tree', 'landslide', 'technical', 'other']),
  stage,
  /** The true place on the line; `kmEnd` when the article gives a section. */
  km: z.number(),
  kmEnd: z.number().nullable(),
});
const articleCase = z.strictObject({
  id,
  url: z.url(),
  title: z.string().min(1),
  /** The real publication instant, in Vietnam time. */
  publishedAt: z.iso.datetime({ offset: true }).endsWith('+07:00'),
  excerpt: z.string().min(1).max(MAX_EXCERPT),
  expected: z.discriminatedUnion('publish', [rejected, incident]),
  /** Why this is expected, and where the km comes from. */
  note: z.string().min(1),
});
const sentenceCase = z.strictObject({
  id,
  title: z.string().min(1),
  sentences: z.array(z.string().min(1)).min(1).max(2),
  expected: z.discriminatedUnion('publish', [z.strictObject({ publish: z.literal(false) }), z.strictObject({ publish: z.literal(true), stage })]),
});
const evalFile = z.strictObject({
  articles: z.array(articleCase),
  /** Made-up sentences: all are read as published at this instant. */
  sentencesPublishedAt: z.iso.datetime({ offset: true }).endsWith('+07:00'),
  sentences: z.array(sentenceCase),
});

export type ArticleCase = z.infer<typeof articleCase>;
export type SentenceCase = z.infer<typeof sentenceCase>;

/** Throws when the file does not have the shape above. */
/** `holdout`: articles nobody tuned the agent on, to be measured once. */
export const readCases = (set: 'cases' | 'holdout' = 'cases'): z.infer<typeof evalFile> => evalFile.parse(readJson(`data/eval/news/${set}.json`));

/** The hosts that a fetch of `url` may reach, from the news source it belongs to; none for another site. */
export const hostsFor = (url: string): readonly string[] =>
  SOURCES.find((s) => s.kind !== 'timetable' && s.hosts.includes(new URL(url).hostname))?.hosts ?? [];

export type Network = { line: LinePlace[]; trainCodes: ReadonlySet<string>; otherStations: string[] };

/** The North–South line and its trains, read as `newsJob` reads them, from a database with the curated data. */
export async function northSouth(): Promise<Network> {
  const curated = readCurated(at('data/curated'));
  if (!curated.ok) throw new Error(`curated dataset is invalid:\n${curated.errors.join('\n')}`);
  const db = await createDb('pglite:memory');
  try {
    await migrate(db);
    await seedDataset(db, curated.data);
    const { line, trains, otherStations } = await loadMainLine(db);
    return { line: withSmallStations(line), trainCodes: new Set(trains.map((t) => t.code)), otherStations };
  } finally {
    await db.$client.close();
  }
}

// ---- what the agent reads ----

/** `excerpt`: the page could not be read, so the case is easier or harder than in production. */
type From = 'page' | 'excerpt' | 'sentences';
export type EvalInput = { id: string; read: () => Promise<Article & { from: From }> };
type Body = { text: string; from: From };

const sleepMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const FETCH_GAP_MS = 2_000;

/** Reads the full article from `dir`, or from its site when it is not there yet, one page every 2 s. */
export function pageReader({ dir, fetchText, sleep = sleepMs }: { dir: string; fetchText: FetchText; sleep?: typeof sleepMs }) {
  let fetched = false;
  return async (c: ArticleCase): Promise<Body> => {
    const file = join(dir, `${c.id}.html`);
    try {
      const cached = existsSync(file);
      if (!cached && fetched) await sleep(FETCH_GAP_MS);
      if (!cached) fetched = true;
      const html = cached ? readFileSync(file, 'utf8') : await fetchText(c.url, hostsFor(c.url));
      const { text } = parseArticle(html);
      if (!text.trim()) throw new Error('no article text');
      if (!cached) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(file, html);
      }
      return { text, from: 'page' };
    } catch (err) {
      console.warn(`${c.id}: page not read, using the excerpt (${err instanceof Error ? err.message : String(err)})`);
      return { text: c.excerpt, from: 'excerpt' };
    }
  };
}

export const articleInput = (c: ArticleCase, read: (c: ArticleCase) => Promise<Body>): EvalInput => ({
  id: c.id,
  read: async () => ({ title: c.title, publishedAt: new Date(c.publishedAt), ...(await read(c)) }),
});

export const sentenceInput = (c: SentenceCase, publishedAt = readCases().sentencesPublishedAt): EvalInput => ({
  id: c.id,
  read: async () => ({ title: c.title, publishedAt: new Date(publishedAt), text: c.sentences.join('\n'), from: 'sentences' }),
});

// ---- the run ----

export type Outcome =
  | ({ published: true } & Pick<IncidentDraft, 'kind' | 'stage' | 'km' | 'kmEnd' | 'placeVi' | 'delays'>)
  | { published: false; reason: string };

/** One finished case. `key` ties it to the code and the text that gave it. */
export type Row = { key: string; id: string; from: From; calls: number; outcome: Outcome; extraction?: Extraction };

/** The agent reads an article this long after it was published. */
const READ_AFTER_MS = 10 * 60_000;

/** The three steps, as `syncNews` (src/ingest/news.ts) runs them on one article. */
/** The fields of an answer that were not valid, as `callTool` names them. */
const badFields = (err: LlmError): string => {
  const fields = /^Invalid \w+ arguments: (.+)$/.exec(err.message)?.[1];
  return fields ? `:${fields.replaceAll(', ', ',')}` : '';
};

async function judge(llm: LlmClient, article: Article, { line, trainCodes, otherStations }: Network): Promise<Pick<Row, 'outcome' | 'extraction'>> {
  const { title, text, publishedAt } = article;
  const now = new Date(publishedAt.getTime() + READ_AFTER_MS);
  const extraction = await extractIncident(llm, { title, text, publishedAt });
  const verdict = gate({ extraction, articleText: `${title}\n${text}`, publishedAt, dateOnly: false, now, line, trainCodes, otherStations });
  if (!verdict.ok) return { extraction, outcome: { published: false, reason: verdict.reason } };
  const { confirmed, failed, delaysConfirmed } = await verifyDraft(llm, { title, text, publishedAt, now, draft: verdict.draft, trainCodes });
  if (!confirmed) return { extraction, outcome: { published: false, reason: `not_confirmed:${failed.join(',')}` } };
  const { kind, stage: draftStage, km, kmEnd, placeVi, delays } = verdict.draft;
  return { extraction, outcome: { published: true, kind, stage: draftStage, km, kmEnd, placeVi, delays: delaysConfirmed ? delays : [] } };
}

const sha256 = (...parts: string[]): string => createHash('sha256').update(parts.join('\0')).digest('hex');

/** Changes with the prompts, the checks, the model adapter and the line, so that old results are not taken for new ones. */
export function codeVersion({ line, trainCodes, otherStations }: Network): string {
  const dir = at('apps/api/src/ingest');
  const files = readdirSync(dir).filter((f) => /^(?:news-.+|location)\.ts$/.test(f)).sort().map((f) => join(dir, f));
  const source = [...files, at('apps/api/src/assistant/gemini.ts')].map((f) => readFileSync(f, 'utf8'));
  return sha256(...source, JSON.stringify(line), [...trainCodes].sort().join(), otherStations.join());
}

export type Store = { load: () => Row[]; append: (row: Row) => void };

/** One JSON object per line, written as soon as its case is finished. */
export function resultStore(file: string): Store {
  return {
    load: () => {
      if (!existsSync(file)) return [];
      return readFileSync(file, 'utf8').split('\n').flatMap((line) => {
        try {
          return [JSON.parse(line) as Row];
        } catch {
          return []; // the empty last line, or one cut short when the run was killed
        }
      });
    },
    append: (row) => {
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${JSON.stringify(row)}\n`);
    },
  };
}

/** An invalid answer is asked for again once; production tries again at its next syncs. */
const MAX_ATTEMPTS = 2;

export type EvalRun = { rows: Record<string, Row>; stopped: LlmError['code'] | null; left: number };

/**
 * Runs every input that has no result yet. Stops, without an error, when the
 * model is out of quota or out of reach: the next run goes on from there.
 */
export async function runEval(deps: { llm: LlmClient; inputs: EvalInput[]; network: Network; store: Store; version: string }): Promise<EvalRun> {
  const { inputs, network, store, version } = deps;
  const known = new Map(store.load().map((row) => [row.key, row]));
  const rows: Record<string, Row> = {};
  const counted = paced(deps.llm, Infinity);

  const waiting: { key: string; id: string; from: From; article: Article }[] = [];
  for (const { id: caseId, read } of inputs) {
    const { from, ...article } = await read();
    const key = sha256(version, caseId, article.title, article.text, article.publishedAt.toISOString());
    const done = known.get(key);
    if (done) rows[caseId] = done;
    else waiting.push({ key, id: caseId, from, article });
  }

  for (const [i, { key, id: caseId, from, article }] of waiting.entries()) {
    const before = counted.calls;
    let result: Pick<Row, 'outcome' | 'extraction'> | undefined;
    for (let attempt = 1; !result; attempt++) {
      try {
        result = await judge(counted, article, network);
      } catch (err) {
        if (!(err instanceof LlmError)) throw err;
        if (err.code !== 'BAD_RESPONSE') return { rows, stopped: err.code, left: waiting.length - i };
        if (attempt === MAX_ATTEMPTS) result = { outcome: { published: false, reason: `llm:${err.code}${badFields(err)}` } };
      }
    }
    const row: Row = { key, id: caseId, from, calls: counted.calls - before, ...result };
    store.append(row);
    rows[caseId] = row;
  }
  return { rows, stopped: null, left: 0 };
}

type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };

/** `llm` with its calls counted and at least `60 / rpm` seconds between their starts. */
export function paced(llm: LlmClient, rpm: number, clock: Clock = { now: Date.now, sleep: sleepMs }): LlmClient & { readonly calls: number } {
  const gapMs = 60_000 / rpm;
  let nextAt = 0;
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    async *stream(req) {
      const wait = nextAt - clock.now();
      if (wait > 0) await clock.sleep(wait);
      nextAt = clock.now() + gapMs;
      calls++;
      yield* llm.stream(req);
    },
  };
}

// ---- scoring ----

export const GOALS = { rejectedPublished: 0, accepted: 11, maxKmError: 5 };

type Place = { km: number; kmEnd: number | null };

/**
 * Km between the true place and the published one; 0 when they touch, as when
 * the app joins reports of one incident (`gapM` in packages/db/src/news-store.ts).
 * A published section can hold the true place and still be wide: see `widthOf`.
 */
export function kmError(a: Place, b: Place): number {
  const gap = Math.max(0, a.km - (b.kmEnd ?? b.km), b.km - (a.kmEnd ?? a.km));
  return Math.round(gap * 1000) / 1000;
}

const widthOf = ({ km, kmEnd }: Place): number => (kmEnd ?? km) - km;
/** A published section longer than this says roughly where, not where. */
const WIDE_KM = 10;

const isOpen = (s: IncidentStage): boolean => s === 'reopened' || s === 'normal';

export type Score = {
  total: number;
  done: number;
  rejected: number;
  rejectedPublished: number;
  incidents: number;
  /** Incidents published within `GOALS.maxKmError`, and rightly as open or closed. */
  accepted: number;
  /** Of those, how many are published as a section of over `WIDE_KM`. */
  wide: number;
  /** Published at the right place but said to be open when closed, or closed when open: not accepted. */
  wrongState: number;
  published: number;
  /** `accepted` of all that is published; null when nothing is. */
  precision: number | null;
  /** `accepted` of all incidents measured. */
  recall: number | null;
  goalsMet: boolean;
};

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b);

/** Scores the article cases that have an outcome. The goals count only when all have one. */
export function score(cases: ArticleCase[], outcomes: Record<string, Outcome>): Score {
  const measured = cases.flatMap(({ id: caseId, expected }) => (outcomes[caseId] ? [{ expected, outcome: outcomes[caseId] }] : []));
  const incidents = measured.filter((m) => m.expected.publish);
  const published = measured.filter((m) => m.outcome.published);
  const placed = published.flatMap(({ expected, outcome }) =>
    expected.publish && outcome.published && kmError(expected, outcome) <= GOALS.maxKmError ? [{ expected, outcome }] : [],
  );
  const isStateRight = (a: (typeof placed)[number]) => isOpen(a.expected.stage) === isOpen(a.outcome.stage);
  const accepted = placed.filter(isStateRight);
  const rejectedPublished = published.filter((m) => !m.expected.publish).length;
  return {
    total: cases.length,
    done: measured.length,
    rejected: measured.length - incidents.length,
    rejectedPublished,
    incidents: incidents.length,
    accepted: accepted.length,
    wide: accepted.filter((a) => widthOf(a.outcome) > WIDE_KM).length,
    wrongState: placed.length - accepted.length,
    published: published.length,
    precision: ratio(accepted.length, published.length),
    recall: ratio(accepted.length, incidents.length),
    goalsMet: rejectedPublished <= GOALS.rejectedPublished && accepted.length >= GOALS.accepted,
  };
}

// ---- the report ----

const label = ({ km, kmEnd }: Place): string => (kmEnd === null ? kmLabel(km) : `${kmLabel(km)} - ${kmLabel(kmEnd)}`);

type Expected = ArticleCase['expected'] | SentenceCase['expected'];

const wanted = (e: Expected): string => {
  if (!e.publish) return 'why' in e ? `reject (${e.why})` : 'reject';
  return 'km' in e ? `publish ${label(e)}` : 'publish';
};

function lineOf(caseId: string, expected: Expected, row: Row | undefined): string[] {
  if (!row) return [caseId, wanted(expected), 'not run', ''];
  const { outcome, from } = row;
  const notes: string[] = [];
  if (!outcome.published) notes.push(outcome.reason);
  else {
    if ('km' in expected) notes.push(`km error ${kmError(expected, outcome)}`);
    if (widthOf(outcome) > WIDE_KM) notes.push(`section of ${Math.round(widthOf(outcome))} km`);
    if (expected.publish && outcome.stage !== expected.stage) notes.push(`stage ${outcome.stage}, expected ${expected.stage}`);
    if ('kind' in expected && outcome.kind !== expected.kind) notes.push(`kind ${outcome.kind}, expected ${expected.kind}`);
  }
  if (from === 'excerpt') notes.push('READ FROM THE EXCERPT');
  return [caseId, wanted(expected), outcome.published ? `published ${label(outcome)}` : 'rejected', notes.join('; ')];
}

function table(lines: string[][]): string {
  const widths = [0, 1, 2].map((i) => Math.max(...lines.map((l) => l[i]!.length)));
  return lines.map((l) => l.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join('  ').trimEnd()).join('\n');
}

const percent = (r: number | null): string => (r === null ? 'none' : `${(r * 100).toFixed(0)}%`);

export type ReportInput = EvalRun & { model: string; calls: number; articles: ArticleCase[]; sentences: SentenceCase[] };

/** One line per case, then the totals. */
export function report({ model, calls, articles, sentences, rows, stopped, left }: ReportInput): string {
  const lines = [...articles, ...sentences].map((c) => lineOf(c.id, c.expected, rows[c.id]));
  const out = [table([['case', 'expected', 'got', 'reason or km error'], ...lines]), ''];
  if (articles.length > 0) {
    const s = score(articles, outcomesOf(rows));
    out.push(
      `Articles measured: ${s.done} of ${s.total}`,
      `Rejected articles published: ${s.rejectedPublished} of ${s.rejected} (goal ${GOALS.rejectedPublished} of 15)`,
      `Incidents accepted within ${GOALS.maxKmError} km: ${s.accepted} of ${s.incidents} (goal ${GOALS.accepted} of 15)`,
      `  of these, only as a section of over ${WIDE_KM} km: ${s.wide}. Not accepted for mixing up open and closed: ${s.wrongState}`,
      `Precision ${percent(s.precision)} (${s.accepted} of ${s.published} published), recall ${percent(s.recall)}`,
    );
  }
  if (sentences.length > 0) {
    const count = (publish: boolean) => {
      const measured = sentences.filter((c) => c.expected.publish === publish && rows[c.id]);
      return `${measured.filter((c) => rows[c.id]!.outcome.published).length} of ${measured.length}`;
    };
    out.push(`Sentences that must be rejected, published: ${count(false)}`, `Sentences that report an incident, published: ${count(true)}`);
  }
  out.push(`Model: ${model}. Calls in this run: ${calls}`);
  if (stopped) out.push(`Stopped by ${stopped}: ${left} case${left === 1 ? '' : 's'} left. Run the same command again later to go on.`);
  return out.join('\n');
}

export const outcomesOf = (rows: Record<string, Row>): Record<string, Outcome> =>
  Object.fromEntries(Object.entries(rows).map(([caseId, row]) => [caseId, row.outcome]));
