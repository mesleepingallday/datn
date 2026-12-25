// The news sync, its job and the operator's retraction, on a small timetable and scripted answers.
import { lineOrder, type NetworkStation } from '@vr/core';
import {
  incidents,
  incidentUpdates,
  insertRunEvents,
  listStations,
  newsItems,
  runEvents,
  upsertSource,
  type Db,
} from '@vr/db';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { ScriptedLlm, type ScriptedStep } from '../src/assistant/fake-llm';
import { LlmError, type LlmClient } from '../src/assistant/llm';
import { DemoClock } from '../src/clock';
import { IngestHttpError, type FetchText } from '../src/ingest/http';
import { newsJob, newsModel, parseNewsMode } from '../src/ingest/jobs';
import { syncNews, vrPublishedAt } from '../src/ingest/news';
import * as newsParse from '../src/ingest/news-parse';
import { createIngestRunner } from '../src/ingest/runner';
import { SOURCES, type Source } from '../src/ingest/sources';
import { LiveBus, type BusEvent } from '../src/live/bus';
import { createLiveService } from '../src/live/service';
import { printable } from '../src/printable';
import { liveDb, trains, vn } from './live-fixtures';
import { extraction, otherStations } from './news-fixtures';

const source = (id: string): Source => SOURCES.find((s) => s.id === id)!;
const tuoitre = source('tuoitre');
const vnexpress = source('vnexpress');
const vr = source('vr');
const MIN = 60_000;

/** 22 Dec, 09:00: one run of SE3 (that of the 21st) is on the line, between Huế and Đà Nẵng. */
const NOW = vn('2026-12-22 09:00');

const BODY = 'Sáng 22-12, sạt lở tại Km 750+200, đoạn ga Huế - ga Đà Nẵng. Tàu SE3 chậm 45 phút. Lực lượng chức năng đang khắc phục.';
const found = { ...extraction, trains: [{ code: 'SE3', delayQuote: 'Tàu SE3 chậm 45 phút' }] };
const report = (over: Partial<typeof found> = {}): ScriptedStep => [
  { type: 'tool_call', id: '1', name: 'report_incident', args: { ...found, ...over } },
];
/** The second check's answer; every question is confirmed unless `over` says otherwise. */
const verdict = (over: Record<string, string> = {}): ScriptedStep => [
  {
    type: 'tool_call',
    id: '2',
    name: 'check_report',
    args: { happened: 'yes', current: 'yes', main_line: 'yes', trains_affected: 'yes', at_place: 'yes', stage_correct: 'yes', delays_correct: 'yes', already_open: 'yes', fully_open: 'yes', still_open: 'yes', same_place: 'yes', ...over },
  },
];
/** `llm` for reading the articles, and `check` for every second check. */
const checkedBy = (llm: ScriptedLlm, check: ScriptedStep = verdict()): LlmClient => ({
  stream: (req) => (req.tools[0]?.name === 'check_report' ? new ScriptedLlm([check]) : llm).stream(req),
});
const limited = () => new LlmError('RATE_LIMITED', 'quota');

type Entry = { slug: string; title?: string; summary?: string; at?: Date | null };
const TITLE = 'Sạt lở, đường sắt Bắc - Nam ách tắc';
const urlOf = (src: Source, slug: string) => new URL(`/tin-tuc/${slug}`, src.url).href;
const rss = (src: Source, entries: Entry[]) =>
  `<rss><channel>${entries
    .map(
      ({ slug, title = TITLE, summary = '', at = new Date(+NOW - 10 * MIN) }) =>
        `<item><title>${title}</title><link>${urlOf(src, slug)}</link><description>${summary}</description>` +
        `${at ? `<pubDate>${at.toUTCString()}</pubDate>` : ''}</item>`,
    )
    .join('')}</channel></rss>`;
const page = (body = BODY, date = '') => 
  `<article class="max-w-3xl"><h1>${TITLE}</h1><div class="border-y"><span>${date}</span></div><div class="prose"><p>${body}</p></div></article>`;

let db: Db;
let line: NetworkStation[];
let pages: Map<string, string | Error>;
let fetched: string[];
let clockNow: Date;
let onFetch: (url: string) => Promise<void>;
const fetchText: FetchText = async (url) => {
  fetched.push(url);
  await onFetch(url);
  const answer = pages.get(url) ?? new IngestHttpError('STATUS', `HTTP 404 from ${url}`);
  if (answer instanceof Error) throw answer;
  return answer;
};
/** Serves a feed with these entries, and a page for each. */
function serve(src: Source, entries: Entry[], body?: string): void {
  pages.set(src.url, rss(src, entries));
  for (const e of entries) pages.set(urlOf(src, e.slug), page(body));
}
const sync = (llm: ScriptedLlm, src = tuoitre, mode: 'shadow' | 'on' = 'on', check?: ScriptedStep) =>
  syncNews({ db, source: src, fetchText, llm: checkedBy(llm, check), mode, now: () => clockNow, line, trains, otherStations, otherTrainCodes: [] });
const items = async () => (await db.select().from(newsItems)).sort((a, b) => a.url.localeCompare(b.url));

beforeEach(async () => {
  db = await liveDb();
  line = lineOrder(trains, await listStations(db));
  for (const s of SOURCES) await upsertSource(db, s);
  pages = new Map();
  fetched = [];
  onFetch = async () => {};
  clockNow = NOW;
}, 30_000);

describe('syncNews', () => {
  it('publishes an article: the incident, its update and the delay of the one run on the line', async () => {
    serve(tuoitre, [{ slug: 'a' }, { slug: 'khac', title: 'Giá vàng hôm nay' }]);
    const llm = new ScriptedLlm([report()]);
    const r = await sync(llm);
    expect(r).toEqual({ publishedAt: [NOW], counts: { published: 1 } });
    expect(fetched).toEqual([tuoitre.url, urlOf(tuoitre, 'a')]);
    expect(await db.select().from(incidents)).toMatchObject([
      { origin: 'news', kmM: 750200, titleVi: 'Sạt lở, đoạn ga Huế – ga Đà Nẵng', announcedAt: NOW },
    ]);
    expect(await db.select().from(incidentUpdates)).toMatchObject([{ stage: 'handling', messageVi: `Theo Tuổi Trẻ: ${TITLE}` }]);
    expect(await db.select().from(runEvents)).toMatchObject([{ trainCode: 'SE3', serviceDate: '2026-12-21', kind: 'delay', delayMin: 45 }]);
    const [item, ...rest] = await items();
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      sourceId: 'tuoitre',
      status: 'published',
      reason: null,
      publishedAt: new Date(+NOW - 10 * MIN),
      extraction: { kind: 'landslide', locationQuote: found.locationQuote, draft: { km: 750.2, stage: 'handling' } },
    });
  });

  it('publishes the incident without a delay that the second check does not confirm', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    expect((await sync(new ScriptedLlm([report()]), tuoitre, 'on', verdict({ delays_correct: 'no' }))).counts).toEqual({ published: 1 });
    expect(await db.select().from(incidents)).toHaveLength(1);
    expect(await db.select().from(runEvents)).toEqual([]);
    expect(await items()).toMatchObject([{ status: 'published', extraction: { draft: { delays: [] } } }]);
  });

  it('reports no delay for a train with two runs on the line', async () => {
    clockNow = vn('2026-12-22 15:00'); // SE9 of the 21st and of the 22nd
    serve(tuoitre, [{ slug: 'a', at: new Date(+clockNow - MIN) }], BODY.replaceAll('SE3', 'SE9'));
    const llm = new ScriptedLlm([report({ trains: [{ code: 'SE9', delayQuote: 'Tàu SE9 chậm 45 phút' }] })]);
    expect((await sync(llm)).counts).toEqual({ published: 1 });
    expect(await db.select().from(runEvents)).toEqual([]);
  });

  describe('a delay when SE9 of the 20th was due at 03:30 and that of the 21st is on the line', () => {
    const late = { trainCode: 'SE9', serviceDate: '2026-12-20', at: vn('2026-12-22 01:00'), kind: 'delay', delayMin: 90 } as const;
    /** The service dates that get the reported 45 minutes. */
    async function reported(): Promise<string[]> {
      serve(tuoitre, [{ slug: 'a', at: new Date(+clockNow - 9 * MIN) }], BODY.replaceAll('SE3', 'SE9'));
      const llm = new ScriptedLlm([report({ trains: [{ code: 'SE9', delayQuote: 'Tàu SE9 chậm 45 phút' }] })]);
      expect((await sync(llm)).counts).toEqual({ published: 1 });
      return (await db.select().from(runEvents)).filter((e) => e.delayMin === 45).map((e) => e.serviceDate);
    }

    it('is dropped while the first may still be under way with it', async () => {
      clockNow = vn('2026-12-22 04:15');
      expect(await reported()).toEqual([]);
    });

    it('goes to the second after that, whatever a scenario says', async () => {
      clockNow = vn('2026-12-22 04:16');
      await insertRunEvents(db, [{ ...late, id: 'demo', scenarioId: 'x' }]);
      expect(await reported()).toEqual(['2026-12-21']);
    });

    it('is dropped when an earlier report keeps the first on the line', async () => {
      clockNow = vn('2026-12-22 04:16');
      await db.insert(newsItems).values({ id: 'old', sourceId: 'vnexpress', url: 'u', title: 't', status: 'published', firstSeenAt: NOW });
      await db.insert(runEvents).values({ ...late, id: 'news', newsItemId: 'old' });
      expect(await reported()).toEqual([]);
    });
  });

  it('in shadow mode keeps the draft and publishes nothing', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    expect(await sync(new ScriptedLlm([report()]), tuoitre, 'shadow')).toEqual({ publishedAt: [], counts: { shadow: 1 } });
    expect(await items()).toMatchObject([
      { status: 'shadow', incidentId: null, processedAt: NOW, extraction: { draft: { km: 750.2, delays: [{ trainCode: 'SE3', delayMin: 45 }] } } },
    ]);
    expect(await db.select().from(incidents)).toEqual([]);
    expect(await db.select().from(runEvents)).toEqual([]);
  });

  it('asks the model again only when the title or the summary changed', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    const llm = new ScriptedLlm([report({ isCurrentIncident: false }), report({ isCurrentIncident: false }), report()]);
    await sync(llm);
    expect(await items()).toMatchObject([{ status: 'rejected', reason: 'not_incident' }]);
    expect((await sync(llm)).counts).toEqual({});
    expect(llm.requests).toHaveLength(1);
    serve(tuoitre, [{ slug: 'a', summary: 'Tóm tắt mới' }]);
    await sync(llm);
    expect(llm.requests).toHaveLength(2);
    serve(tuoitre, [{ slug: 'a', summary: 'Tóm tắt mới', title: `${TITLE} (cập nhật)` }]);
    expect((await sync(llm)).counts).toEqual({ published: 1 });
  });

  it.each(['RATE_LIMITED', 'UNAVAILABLE'] as const)('stops calling the model after %s, which counts against no article', async (code) => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }]);
    const failing = Array.from({ length: 6 }, () => new LlmError(code, 'x'));
    const llm = new ScriptedLlm([...failing, report(), report()]);
    for (let i = 1; i <= 6; i++) {
      expect((await sync(llm)).counts).toEqual({ pending: 2 });
      expect(llm.requests).toHaveLength(i);
    }
    expect(await items()).toMatchObject([
      { status: 'pending', attempts: 0, reason: `llm:${code}` },
      { status: 'pending', attempts: 0, reason: `llm:${code}` },
    ]);
    expect((await sync(llm)).counts).toEqual({ published: 2 });
  });

  it('does not let an article that always fails hold up a newer one', async () => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }]);
    const down = () => new LlmError('UNAVAILABLE', 'x');
    const llm = new ScriptedLlm([down(), report(), down()]);
    expect((await sync(llm)).counts).toEqual({ pending: 2 });
    expect((await sync(llm)).counts).toEqual({ published: 1, pending: 1 });
    expect(await items()).toMatchObject([{ status: 'pending', reason: 'llm:UNAVAILABLE' }, { status: 'published' }]);
  });

  it('gives up on an article at the 5th bad answer', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    const llm = new ScriptedLlm(Array.from({ length: 5 }, () => new LlmError('BAD_RESPONSE', 'x')));
    for (let attempts = 1; attempts <= 4; attempts++) {
      expect((await sync(llm)).counts).toEqual({ pending: 1 });
      expect(await items()).toMatchObject([{ attempts, reason: 'llm:BAD_RESPONSE' }]);
    }
    expect((await sync(llm)).counts).toEqual({ failed: 1 });
    expect((await sync(llm)).counts).toEqual({});
  });

  it('gives up on an article that waited for 12 hours', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    pages.set(vr.url, `<a href="/tin-tuc/a">${TITLE}</a>`);
    pages.set('https://vr.com.vn/tin-tuc/a', page(BODY, '22/12/2026'));
    await sync(new ScriptedLlm([limited()]));
    await sync(new ScriptedLlm([limited()]), vr);
    clockNow = new Date(+NOW + 12 * 60 * MIN + 1);
    fetched = [];
    expect((await sync(new ScriptedLlm([]))).counts).toEqual({ rejected: 1 });
    expect((await sync(new ScriptedLlm([]), vr)).counts).toEqual({ rejected: 1 });
    expect((await items()).map((i) => i.reason)).toEqual(['stale', 'stale']);
    expect(fetched).toEqual([tuoitre.url, vr.url]);
  });

  it('never asks the model about an article without text', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    const parse = vi.spyOn(newsParse, 'parseArticle').mockReturnValue({ text: ' \n', date: null });
    const llm = new ScriptedLlm([]);
    try {
      expect((await sync(llm)).counts).toEqual({ pending: 1 });
    } finally {
      parse.mockRestore();
    }
    expect(llm.requests).toHaveLength(0);
    expect(await items()).toMatchObject([{ attempts: 1, reason: 'error: no article text' }]);
  });

  it('fetches at most 10 articles per sync, failed ones included', async () => {
    const entries = Array.from({ length: 12 }, (_, i) => ({ slug: `n${i}` }));
    pages.set(tuoitre.url, rss(tuoitre, entries));
    expect((await sync(new ScriptedLlm([]))).counts).toEqual({ pending: 12 });
    expect(fetched).toHaveLength(1 + 10);
    expect((await items()).filter((i) => i.attempts === 1)).toHaveLength(10);
  });

  it('takes no new article after 2 minutes, or once told to stop', async () => {
    serve(tuoitre, ['a', 'b', 'c'].map((slug, i) => ({ slug, at: new Date(+NOW - (30 - i) * MIN) })));
    const slow: FetchText = async (url, hosts) => {
      if (url !== tuoitre.url) clockNow = new Date(+clockNow + MIN);
      return fetchText(url, hosts);
    };
    const run = (over: Partial<Parameters<typeof syncNews>[0]>) =>
      syncNews({ db, source: tuoitre, fetchText: slow, llm: checkedBy(new ScriptedLlm([report(), report()])), mode: 'shadow', now: () => clockNow, line, trains, otherStations, otherTrainCodes: [], ...over });
    expect((await run({})).counts).toEqual({ shadow: 2, pending: 1 });
    expect((await run({ stopping: () => true })).counts).toEqual({ pending: 1 });
    expect((await run({ stopping: () => false })).counts).toEqual({ shadow: 1 });
  });

  it('does not start the second check once told to stop', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    const llm = new ScriptedLlm([report()]);
    const stopping = () => llm.requests.length > 0;
    const r = await syncNews({ db, source: tuoitre, fetchText, llm, mode: 'on', now: () => clockNow, line, trains, otherStations, otherTrainCodes: [], stopping });
    expect(r).toEqual({ publishedAt: [], counts: { pending: 1 } });
    expect(await items()).toMatchObject([{ status: 'pending', attempts: 0, reason: null }]);
  });

  it('skips an entry that cannot be stored', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      serve(tuoitre, [{ slug: 'x'.repeat(2000) }, { slug: 'a' }]);
      // The url is taken by another item, so this one cannot be inserted.
      await db.insert(newsItems).values({ id: 'other', sourceId: 'vr', url: urlOf(tuoitre, 'b'), title: 't', status: 'rejected', firstSeenAt: NOW });
      pages.set(tuoitre.url, rss(tuoitre, [{ slug: 'x'.repeat(2000) }, { slug: 'b' }, { slug: 'a' }]));
      expect((await sync(new ScriptedLlm([report()]))).counts).toEqual({ published: 1 });
      expect(log).toHaveBeenCalledTimes(1);
      expect(await items()).toHaveLength(2);
    } finally {
      log.mockRestore();
    }
  });

  it('retries an article that could not be fetched, and goes on with the others', async () => {
    const at = (min: number) => new Date(+NOW - min * MIN);
    serve(tuoitre, [{ slug: 'a', at: at(30) }, { slug: 'b', at: at(20) }, { slug: 'c', at: at(10) }]);
    pages.set(urlOf(tuoitre, 'a'), new IngestHttpError('TIMEOUT', 'slow'));
    pages.set(urlOf(tuoitre, 'b'), new TypeError('odd\u0007 trouble'));
    expect((await sync(new ScriptedLlm([report()]))).counts).toEqual({ pending: 2, published: 1 });
    expect(await items()).toMatchObject([
      { status: 'pending', attempts: 1, reason: 'fetch:TIMEOUT' },
      { status: 'pending', attempts: 1, reason: 'error: odd trouble' },
      { status: 'published' },
    ]);
  });

  it('rejects an old or undated article without fetching it', async () => {
    serve(tuoitre, [
      { slug: 'a', at: new Date(+NOW - 12 * 60 * MIN - 1000) },
      { slug: 'b', at: null },
    ]);
    const llm = new ScriptedLlm([]);
    expect((await sync(llm)).counts).toEqual({ rejected: 2 });
    expect(fetched).toEqual([tuoitre.url]);
    expect((await items()).map((i) => i.reason)).toEqual(['stale', 'no_date']);
  });

  it.each(['on', 'shadow'] as const)('in mode %s rejects what the second check does not confirm', async (mode) => {
    serve(tuoitre, [{ slug: 'a' }]);
    const r = await sync(new ScriptedLlm([report()]), tuoitre, mode, verdict({ current: 'no', stage_correct: 'unclear' }));
    expect(r).toEqual({ publishedAt: [], counts: { rejected: 1 } });
    expect(await items()).toMatchObject([
      { status: 'rejected', reason: 'not_confirmed:current,stage_correct', incidentId: null, extraction: { draft: { km: 750.2 } } },
    ]);
    expect(await db.select().from(incidents)).toEqual([]);
  });

  it('reads the article again when the second check could not be made', async () => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }]);
    const llm = new ScriptedLlm([report(), report(), report(), report()]);
    expect((await sync(llm, tuoitre, 'on', limited())).counts).toEqual({ pending: 2 });
    expect(llm.requests).toHaveLength(1);
    expect(await items()).toMatchObject([{ attempts: 0, reason: 'llm:RATE_LIMITED' }, { attempts: 0 }]);
    expect((await sync(llm, tuoitre, 'on', new LlmError('BAD_RESPONSE', 'x'))).counts).toEqual({ pending: 2 });
    expect(await items()).toMatchObject([{ attempts: 1 }, { attempts: 1 }]);
    expect(await db.select().from(incidents)).toEqual([]);
  });

  it('starts an article only when its three questions fit in the 10 of a sync', async () => {
    const entries = Array.from({ length: 7 }, (_, i) => ({ slug: `n${i}`, at: new Date(+NOW - (i + 1) * MIN) }));
    serve(tuoitre, entries);
    const llm = new ScriptedLlm(entries.map(() => report()));
    expect((await sync(llm, tuoitre, 'shadow')).counts).toEqual({ shadow: 4, pending: 3 });
    expect(llm.requests).toHaveLength(4);
  });

  it('asks at most 10 times per sync, about the oldest first', async () => {
    const entries = Array.from({ length: 12 }, (_, i) => ({ slug: `n${String(i).padStart(2, '0')}`, at: new Date(+NOW - (i + 1) * MIN) }));
    serve(tuoitre, entries);
    const llm = new ScriptedLlm(entries.map(() => report({ isCurrentIncident: false })));
    expect((await sync(llm)).counts).toEqual({ rejected: 8, pending: 4 });
    expect(fetched[1]).toBe(urlOf(tuoitre, 'n11'));
    expect((await items()).filter((i) => i.status === 'pending').map((i) => i.url)).toEqual(['n00', 'n01', 'n02', 'n03'].map((n) => urlOf(tuoitre, n)));
    pages.set(tuoitre.url, rss(tuoitre, [])); // gone from the feed, still processed
    expect((await sync(llm)).counts).toEqual({ rejected: 4 });
  });

  describe('a quote that shows no place', () => {
    const poor = () => report({ locationQuote: 'Lực lượng chức năng đang khắc phục.' });

    it('is asked for once more, and the second answer is the one that counts', async () => {
      serve(tuoitre, [{ slug: 'a' }]);
      const llm = new ScriptedLlm([poor(), report()]);
      expect((await sync(llm)).counts).toEqual({ published: 1 });
      expect(llm.requests).toHaveLength(2);
      expect(await items()).toMatchObject([{ status: 'published', attempts: 0, extraction: { locationQuote: found.locationQuote } }]);
    });

    it('gives the reason of the second answer, and is not asked for a third time', async () => {
      serve(tuoitre, [{ slug: 'a' }]);
      const llm = new ScriptedLlm([poor(), report({ stageQuote: 'không có trong bài' }), report()]);
      expect((await sync(llm)).counts).toEqual({ rejected: 1 });
      expect(llm.requests).toHaveLength(2);
      expect(await items()).toMatchObject([{ reason: 'ungrounded', extraction: { stageQuote: 'không có trong bài' } }]);
    });

    it('counts in the 10 questions of a sync', async () => {
      const entries = Array.from({ length: 6 }, (_, i) => ({ slug: `n${i}`, at: new Date(+NOW - (i + 1) * MIN) }));
      serve(tuoitre, entries);
      const llm = new ScriptedLlm(entries.flatMap(() => [poor(), report()]));
      expect((await sync(llm, tuoitre, 'shadow')).counts).toEqual({ shadow: 3, pending: 3 });
      expect(llm.requests).toHaveLength(6); // and 3 second checks
    });

    it('is not asked for again once told to stop', async () => {
      serve(tuoitre, [{ slug: 'a' }]);
      const llm = new ScriptedLlm([poor(), report()]);
      const stopping = () => llm.requests.length > 0;
      const r = await syncNews({ db, source: tuoitre, fetchText, llm, mode: 'on', now: () => clockNow, line, trains, otherStations, otherTrainCodes: [], stopping });
      expect(r.counts).toEqual({ pending: 1 });
      expect(llm.requests).toHaveLength(1);
      expect(await items()).toMatchObject([{ status: 'pending', attempts: 0, reason: null }]);
    });
  });

  it('gives each published article its own instant', async () => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }]);
    expect((await sync(new ScriptedLlm([report(), report()]))).publishedAt).toEqual([NOW, new Date(+NOW + 1)]);
  });

  it('says why an accepted article changed nothing', async () => {
    const reopened = 'Đến 8 giờ, đường sắt đã thông tuyến.';
    serve(tuoitre, [{ slug: 'a' }], `${BODY} ${reopened}`);
    const r = await sync(new ScriptedLlm([report({ stage: 'reopened', stageQuote: 'đường sắt đã thông tuyến' })]));
    expect(r).toEqual({ publishedAt: [], counts: { rejected: 1 } });
    expect(await items()).toMatchObject([{ status: 'rejected', reason: 'merged_ignored:already_over', incidentId: null }]);
  });

  describe('a reopening near a closed line', () => {
    type News = { at: string; title: string; place: string; says: string } & Partial<typeof found>;
    /** Publishes each article 10 minutes after its time. Gives the stages told of each incident, by its title. */
    async function told(...articles: News[]): Promise<Record<string, string[]>> {
      for (const [i, { at, title, place, says, ...over }] of articles.entries()) {
        clockNow = new Date(+vn(at) + 10 * MIN);
        serve(tuoitre, [{ slug: `n${i}`, title, at: vn(at) }], `${place} ${says}`);
        const none = { occurredOn: '', stationFrom: null, stationTo: null, trains: [] };
        await sync(new ScriptedLlm([report({ ...none, locationQuote: place, stageQuote: says, ...over } as Partial<typeof found>)]));
      }
      const updates = await db.select().from(incidentUpdates).orderBy(incidentUpdates.at);
      return Object.fromEntries((await db.select().from(incidents)).map((n) => [n.titleVi, updates.filter((u) => u.incidentId === n.id).map((u) => u.stage)]));
    }
    const lastReason = async () => (await items()).at(-1)!.reason;
    const work = 'Công nhân đang khắc phục.';
    const open = 'Đến 9h30, đường sắt đã thông tuyến.';

    const flood: News = {
      at: '2026-12-22 08:00', title: 'Lũ gây ngập đường sắt Bắc - Nam', kind: 'flooding', stationFrom: 'Đông Hà', stationTo: 'Huế',
      place: 'Sáng 22/12, nước lũ dâng cao gây ngập đường ray đoạn từ ga Đông Hà đến ga Huế, nhiều tàu phải dừng.', says: work,
    };
    const flooded = 'Ngập lụt, đoạn ga Đông Hà – ga Huế';

    it('does not open a flooded section when a lorry at one of its stations is cleared', async () => {
      const lorry: News = {
        at: '2026-12-22 10:00', title: 'Tàu hàng tông xe tải ở Huế', kind: 'other', stage: 'reopened', stationFrom: 'Hiền Sỹ',
        place: 'Sáng 22/12, tàu hàng tông xe tải tại đường ngang gần ga Hiền Sỹ, đường sắt tê liệt.', says: open,
      };
      expect(await told(flood, lorry)).toEqual({ [flooded]: ['handling'] });
      expect(await lastReason()).toBe('merged_ignored:other_event');
    });

    it('opens it when the flood is over', async () => {
      expect(await told(flood, { ...flood, at: '2026-12-22 10:00', stage: 'reopened', says: open })).toEqual({ [flooded]: ['handling', 'reopened'] });
    });

    const slide: News = {
      at: '2026-12-22 08:00', title: 'Sạt lở đường sắt Bắc - Nam',
      place: 'Sáng 22/12, đất đá sạt xuống đường sắt tại Km 760+100, tàu phải dừng.', says: work,
    };

    it('does not open a landslide when a derailment at the next station is cleared', async () => {
      const derailed: News = {
        at: '2026-12-22 10:00', title: 'Tàu trật bánh gần ga Lăng Cô', kind: 'technical', stage: 'reopened', stationFrom: 'Lăng Cô',
        place: 'Sáng 22/12, một tàu hàng trật bánh gần ga Lăng Cô.', says: open,
      };
      expect(await told(slide, derailed)).toEqual({ 'Sạt lở, Km 760+100': ['handling'] });
      expect(await lastReason()).toBe('merged_ignored:other_event');
    });

    it('opens it when the landslide is cleared', async () => {
      expect(await told(slide, { ...slide, at: '2026-12-22 10:00', stage: 'reopened', says: open })).toEqual({ 'Sạt lở, Km 760+100': ['handling', 'reopened'] });
    });

    const again: News = {
      at: '2026-12-22 07:00', title: 'Đường sắt qua đèo Hải Vân lại sạt lở',
      place: 'Rạng sáng 22/12, đất đá sạt xuống đường sắt tại Km 766+300, tàu phải dừng.', says: work,
    };
    const yesterday = (says: string): News => ({
      at: '2026-12-22 09:00', title: 'Hàng trăm công nhân xuyên đêm cứu đường sắt', stage: 'reopened',
      place: 'Ngày 21/12, đất đá sạt xuống đường sắt tại Km 766+300.', says,
    });

    it.each(['Đường sắt đã thông tuyến lúc 20h hôm qua.', 'Đến 5h cùng ngày, đường sắt đã thông tuyến.'])(
      "does not open this morning's landslide by yesterday's reopening: %s",
      async (says) => {
        expect(await told(again, yesterday(says))).toEqual({ 'Sạt lở, Km 766+300': ['handling'] });
        expect(await lastReason()).toBe('merged_ignored:other_event');
      },
    );

    it('opens it by the reopening of today', async () => {
      const today: News = { ...again, at: '2026-12-22 09:00', title: 'Đường sắt qua đèo Hải Vân thông tuyến', stage: 'reopened', says: 'Đường sắt đã thông tuyến lúc 8h30 sáng nay.' };
      expect(await told(again, today)).toEqual({ 'Sạt lở, Km 766+300': ['handling', 'reopened'] });
    });

    it('opens what was told by one station when the next article gives the km', async () => {
      const near: News = { ...slide, stationFrom: 'Lăng Cô', place: 'Sáng 22/12, đất đá sạt xuống đường sắt gần ga Lăng Cô, tàu phải dừng.' };
      expect(await told(near, { ...slide, at: '2026-12-22 10:00', stage: 'reopened', says: open })).toEqual({ 'Sạt lở, khu vực ga Lăng Cô': ['handling', 'reopened'] });
    });

    const at = (km: string, over: Partial<News> = {}): News => ({ ...slide, place: `Sáng 22/12, đất đá sạt xuống đường sắt tại ${km}, tàu phải dừng.`, ...over });
    const reopened = { stage: 'reopened', says: open } as const;
    const north = 'Sạt lở, Km 760+100';
    const south = 'Sạt lở, Km 764+200';

    describe('beside a line that is already open again', () => {
      const first = at('Km 760+100', { at: '2026-12-22 05:00' });
      const over = { ...first, stage: 'reopened', says: 'Đường sắt đã thông tuyến lúc 6h30 sáng nay.' } as const;
      const second = at('Km 764+200', { at: '2026-12-22 13:40' });
      const normal = { stage: 'normal', says: 'Các tàu đã chạy bình thường.' } as const;

      it('takes another story of that reopening for the open one', async () => {
        const steps = await told(first, { ...over, at: '2026-12-22 07:00' }, second, { ...over, at: '2026-12-22 14:30' });
        expect(steps).toEqual({ [north]: ['handling', 'reopened', 'reopened'], [south]: ['handling'] });
      });

      it('moves the open one on to normal', async () => {
        const steps = await told(first, { ...over, at: '2026-12-22 07:00' }, second, { ...over, ...normal, at: '2026-12-22 14:30' });
        expect(steps).toEqual({ [north]: ['handling', 'reopened', 'normal'], [south]: ['handling'] });
      });

      it('does so on the next day too', async () => {
        const place = 'Chiều 21/12, đất đá sạt xuống đường sắt tại Km 760+100, tàu phải dừng.';
        const steps = await told(
          { ...first, place, at: '2026-12-21 15:00' },
          { ...first, place, ...reopened, at: '2026-12-21 20:00', says: 'Đường sắt đã thông tuyến lúc 19h30 tối nay.' },
          { ...second, at: '2026-12-22 08:00' },
          { ...first, place, ...normal, at: '2026-12-22 09:00' },
        );
        expect(steps).toEqual({ [north]: ['handling', 'reopened', 'normal'], [south]: ['handling'] });
      });

      it('opens the closed one by news of its own km', async () => {
        const steps = await told(first, { ...over, at: '2026-12-22 07:00' }, second, { ...second, at: '2026-12-22 15:00', stage: 'reopened', says: 'Đường sắt đã thông tuyến lúc 14h45 chiều nay.' });
        expect(steps).toEqual({ [north]: ['handling', 'reopened'], [south]: ['handling', 'reopened'] });
      });
    });

    const nearHue: News = {
      at: '2026-12-22 11:00', title: 'Nước rút, đường sắt gần ga Huế thông tuyến', kind: 'flooding', stationFrom: 'Huế',
      place: 'Sáng 22/12, nước lũ gây ngập đường ray gần ga Huế, tàu phải dừng.', ...reopened,
    };

    it('takes news of one end of an open section for that section, not for the slide beside it', async () => {
      const steps = await told(at('Km 694+000', { at: '2026-12-22 07:00' }), flood, { ...flood, ...reopened, at: '2026-12-22 10:00' }, nearHue);
      expect(steps).toEqual({ [flooded]: ['handling', 'reopened', 'reopened'], 'Sạt lở, Km 694+000': ['handling'] });
    });

    it('opens neither the section nor the slide beside it by news of one end', async () => {
      expect(await told(at('Km 694+000', { at: '2026-12-22 07:00' }), flood, nearHue)).toEqual({ [flooded]: ['handling'], 'Sạt lở, Km 694+000': ['handling'] });
      expect(await lastReason()).toBe('merged_ignored:other_event');
    });

    const tree = (where: string, stationFrom: string | null = null): News => ({
      at: '2026-12-22 10:00', title: 'Cây đổ chắn đường sắt', kind: 'fallen_tree', stationFrom,
      place: `Sáng 22/12, một cây xanh đổ chắn đường sắt ${where}, tàu phải dừng.`, ...reopened,
    });
    const flooding = { kind: 'flooding', title: 'Lũ gây ngập đường sắt' } as const;
    const between = (a: string, b: string): News => ({
      ...flood, stationFrom: a, stationTo: b, place: `Sáng 22/12, nước lũ gây ngập đường ray đoạn từ ga ${a} đến ga ${b}, nhiều tàu phải dừng.`,
    });
    const derailed: News = {
      at: '2026-12-22 07:00', title: 'Tàu trật bánh trên đường sắt', kind: 'technical', says: work,
      place: 'Sáng 22/12, một tàu hàng trật bánh trên đường sắt tại Km 700+000.',
    };
    it.each<[string, News[]]>([
      ['a section by news of one of its stations', [between('Lăng Cô', 'Hải Vân Bắc'), tree('gần ga Lăng Cô', 'Lăng Cô')]],
      ['a km range by news of one station', [
        { ...slide, ...flooding, place: 'Sáng 22/12, nước lũ gây ngập đường sắt từ Km 745+000 đến Km 758+000, tàu phải dừng.' },
        tree('gần ga Lăng Cô', 'Lăng Cô'),
      ]],
      ['a derailment with a slide merged into it, by the end of the derailment', [derailed, at('Km 703+500'), { ...derailed, ...reopened, at: '2026-12-22 10:00' }]],
      ['a slide with a flooded section merged into it, by the end of the slide', [
        at('Km 650+000', { at: '2026-12-22 07:00' }), flood, at('Km 650+000', { at: '2026-12-22 10:00', ...reopened }),
      ]],
      ['a section by a tree inside it, though an article names one station there', [
        between('Phò Trạch', 'Văn Xá'),
        { ...slide, ...flooding, at: '2026-12-22 09:00', stationFrom: 'Hiền Sỹ', place: 'Sáng 22/12, nước lũ gây ngập đường ray gần ga Hiền Sỹ, tàu phải dừng.' },
        tree('tại Km 662+000'),
      ]],
    ])('does not open %s', async (_, news) => {
      const steps = await told(...news);
      expect(Object.values(steps)).toEqual([news.slice(1).map(() => 'handling')]);
      expect(await lastReason()).toBe('merged_ignored:other_event');
    });

    it.each([
      ['Ngày 21/12, đất đá sạt xuống đường sắt tại Km 766+300.', 'Đường sắt đã thông tuyến.'],
      ['Đất đá sạt xuống đường sắt tại Km 766+300.', 'Đến 5h cùng ngày, đường sắt đã thông tuyến.'],
    ])("does not open this morning's landslide when the day is that of the event, or unknown: %s", async (place, says) => {
      expect(await told(again, { ...yesterday(says), place })).toEqual({ 'Sạt lở, Km 766+300': ['handling'] });
      expect(await lastReason()).toBe('merged_ignored:other_event');
    });

    it('opens a km range, and then moves it on to normal', async () => {
      const range = { ...slide, ...flooding, place: 'Sáng 22/12, nước lũ gây ngập đường sắt từ Km 745+000 đến Km 758+000, tàu phải dừng.' };
      const steps = await told(range, { ...range, ...reopened, at: '2026-12-22 10:00' }, { ...range, at: '2026-12-22 12:00', stage: 'normal', says: 'Đến 11h30, đường sắt đã hoạt động bình thường.' });
      expect(Object.values(steps)).toEqual([['handling', 'reopened', 'normal']]);
    });

    it('opens a line after midnight, and one that goes straight to normal', async () => {
      const night = at('Km 760+100', { at: '2026-12-21 22:00', place: 'Tối 21/12, đất đá sạt xuống đường sắt tại Km 760+100, tàu phải dừng.' });
      expect(await told(night, { ...night, at: '2026-12-22 02:00', stage: 'normal', says: 'Đến 1h sáng nay, đường sắt đã hoạt động bình thường.' })).toEqual({ [north]: ['handling', 'normal'] });
    });
  });

  it('never stores more than short quotes', async () => {
    const long = 'x'.repeat(250);
    serve(tuoitre, [{ slug: 'a', title: `${TITLE} ${long.repeat(9)}` }]);
    const answer = report({ locationQuote: long, trains: Array(15).fill({ code: 'SE3', delayQuote: long }) });
    await sync(new ScriptedLlm([answer, answer]));
    const [item] = await items();
    expect(item).toMatchObject({ status: 'rejected' });
    expect(item!.title.length).toBeLessThanOrEqual(300);
    const { locationQuote, trains: quoted } = item!.extraction as typeof found;
    expect(locationQuote.length).toBeLessThanOrEqual(200);
    expect(quoted).toHaveLength(10);
    expect(quoted[0]!.delayQuote.length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(item)).not.toContain('Lực lượng chức năng đang khắc phục.');
  });

  it.each([
    ['cannot be fetched', new IngestHttpError('TIMEOUT', 'slow')],
    ['is not RSS', '<html></html>'],
  ])('throws when the feed %s', async (_, answer) => {
    pages.set(tuoitre.url, answer);
    await expect(sync(new ScriptedLlm([]))).rejects.toThrow();
  });
});

describe('vr.com.vn', () => {
  const home = (...slugs: string[]) => slugs.map((s) => `<a href="/tin-tuc/${s}">${TITLE}</a>`).join('');

  it('reads the date from the article, a day without a time', async () => {
    pages.set(vr.url, home('a', 'b', 'c'));
    pages.set('https://vr.com.vn/tin-tuc/a', page(BODY, '22/12/2026'));
    pages.set('https://vr.com.vn/tin-tuc/b', page(BODY, '21/12/2026'));
    pages.set('https://vr.com.vn/tin-tuc/c', page(BODY));
    expect((await sync(new ScriptedLlm([report(), report()]), vr)).counts).toEqual({ published: 2, rejected: 1 });
    expect(await items()).toMatchObject([
      { status: 'published', dateOnly: true, publishedAt: NOW },
      { status: 'published', dateOnly: true, publishedAt: vn('2026-12-21 23:59') },
      { status: 'rejected', reason: 'no_date', dateOnly: true },
    ]);
    expect(await db.select().from(runEvents)).toEqual([]); // no time of day: no delays
  });

  it('still reads an article that is edited later the same day, but opens nothing by it before the next day', async () => {
    pages.set(vr.url, home('a'));
    pages.set('https://vr.com.vn/tin-tuc/a', page(BODY, '22/12/2026'));
    await sync(new ScriptedLlm([report()]), vr);
    clockNow = vn('2026-12-22 22:00');
    pages.set(vr.url, `<a href="/tin-tuc/a">Đã thông tuyến đường sắt Bắc - Nam</a>`);
    pages.set('https://vr.com.vn/tin-tuc/a', page(`${BODY} Đường sắt đã thông tuyến.`, '22/12/2026'));
    const reopened = () => new ScriptedLlm([report({ stage: 'reopened', stageQuote: 'Đường sắt đã thông tuyến' })]);
    expect((await sync(reopened(), vr)).counts).toEqual({ rejected: 1 });
    // It may be from before the incident: the article has no time of day.
    expect(await items()).toMatchObject([{ reason: 'merged_ignored:other_event' }]);
    expect((await db.select().from(incidentUpdates)).map((u) => u.stage)).toEqual(['handling']);

    clockNow = vn('2026-12-23 07:00');
    pages.set(vr.url, home('b'));
    pages.set('https://vr.com.vn/tin-tuc/b', page(`${BODY} Đường sắt đã thông tuyến.`, '23/12/2026'));
    // The date of the article is not the day of the reopening: that may be before the incident.
    expect((await sync(reopened(), vr)).counts).toEqual({ rejected: 1 });
    pages.set(vr.url, home('c'));
    const stageQuote = 'Ngày 23/12, đường sắt đã thông tuyến';
    pages.set('https://vr.com.vn/tin-tuc/c', page(`${BODY} ${stageQuote}.`, '23/12/2026'));
    expect((await sync(new ScriptedLlm([report({ stage: 'reopened', stageQuote })]), vr)).counts).toEqual({ published: 1 });
    expect((await db.select().from(incidentUpdates)).map((u) => u.stage).sort()).toEqual(['handling', 'reopened']);
  });

  it('gives an instant for a date', () => {
    expect(vrPublishedAt('22/12/2026', NOW)).toEqual(NOW);
    expect(vrPublishedAt('21/12/2026', NOW)).toEqual(vn('2026-12-21 23:59'));
    expect([null, '31/02/2026', 'x'].map((d) => vrPublishedAt(d, NOW))).toEqual([null, null, null]);
  });

  it('rejects an old article without asking the model', async () => {
    pages.set(vr.url, home('a'));
    pages.set('https://vr.com.vn/tin-tuc/a', page(BODY, '20/12/2026'));
    expect((await sync(new ScriptedLlm([]), vr)).counts).toEqual({ rejected: 1 });
    expect(await items()).toMatchObject([{ reason: 'stale', publishedAt: vn('2026-12-20 23:59') }]);
  });

  it('fails when the home page has no news links', async () => {
    pages.set(vr.url, '<html>Bảo trì</html>');
    await expect(sync(new ScriptedLlm([]), vr)).rejects.toThrow('no news links');
  });
});

describe('news job and operator routes', () => {
  const KEY = 'k';
  let clock: DemoClock;
  let bus: LiveBus;
  let events: BusEvent[];

  beforeEach(() => {
    clock = new DemoClock(null, () => clockNow);
    bus = new LiveBus();
    events = [];
    bus.subscribe((e) => events.push(e));
  });

  function setup(llm: ScriptedLlm, ...sources: Source[]) {
    const live = createLiveService(db, { now: () => clock.now(), clock });
    const now = () => clockNow;
    const jobs = sources.map((s) => newsJob({ source: s, db, fetchText, llm: checkedBy(llm), mode: 'on', now, clock, live, bus }));
    const ingest = createIngestRunner({ db, jobs, now });
    const app = createApp(db, { clock, live, bus, ingest, opsKey: KEY });
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await app.request(path, {
        method,
        headers: { 'content-type': 'application/json', 'x-ops-key': KEY },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, body: (await res.json()) as any };
    };
    return { app, call };
  }

  it('takes a feed to one incident, a notice on the live stream and the name of the outlet', async () => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }]);
    serve(vnexpress, [{ slug: 'b' }]);
    const { app, call } = setup(new ScriptedLlm([report(), report()]), tuoitre, vnexpress);
    const res = await app.request('/live/stream');
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = (await reader.read()).value!;

    expect(await call('POST', '/ops/ingest/run', { source: 'tuoitre' })).toMatchObject({ status: 200, body: { detail: '1 published' } });
    while (!text.includes('event: notice')) text += (await reader.read()).value!;
    await reader.cancel();
    expect(text).toContain(`Theo Tuổi Trẻ: ${TITLE}`);

    clockNow = new Date(+NOW + 10 * MIN);
    await call('POST', '/ops/ingest/run', { source: 'vnexpress' });
    const list = (await call('GET', '/incidents?active=1')).body;
    expect(list).toHaveLength(1);
    const detail = (await call('GET', `/incidents/${list[0].id}`)).body;
    expect(detail.updates.map((u: any) => u.messageVi)).toEqual([`Theo Tuổi Trẻ: ${TITLE}`, `Theo VnExpress: ${TITLE}`]);
    // The second outlet told nothing new.
    expect(events.map((e) => e.type === 'notice' && e.notice.kind).sort()).toEqual(['delay', 'incident_stage']);
  });

  it('sends each notice once when articles are published at the same time', async () => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }], `${BODY} Đường sắt đã thông tuyến.`);
    const { call } = setup(new ScriptedLlm([report(), report({ stage: 'reopened', stageQuote: 'Đường sắt đã thông tuyến' })]), tuoitre);
    await call('POST', '/ops/ingest/run', { source: 'tuoitre' });
    const ids = events.map((e) => (e.type === 'notice' ? e.notice.id : ''));
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('sends the notices of an article before it reads the next one', async () => {
    serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }]);
    const { call } = setup(new ScriptedLlm([report(), report()]), tuoitre);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    onFetch = async (url) => {
      if (url === urlOf(tuoitre, 'b')) await held;
    };
    const running = call('POST', '/ops/ingest/run', { source: 'tuoitre' });
    try {
      await vi.waitFor(() => expect(events.map((e) => e.type === 'notice' && e.notice.kind).sort()).toEqual(['delay', 'incident_stage']));
      expect(await items()).toMatchObject([{ status: 'published' }, { status: 'pending' }]);
    } finally {
      release();
    }
    expect((await running).body.detail).toBe('2 published');
  });

  it('publishes on when notices fail', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      serve(tuoitre, [{ slug: 'a', at: new Date(+NOW - 20 * MIN) }, { slug: 'b' }]);
      const onPublished = vi.fn(async () => Promise.reject(new Error('down')));
      const llm = checkedBy(new ScriptedLlm([report(), report()]));
      const r = await syncNews({ db, source: tuoitre, fetchText, llm, mode: 'on', now: () => clockNow, line, trains, otherStations, otherTrainCodes: [], onPublished });
      expect(r.counts).toEqual({ published: 2 });
      expect(onPublished.mock.calls).toEqual([[NOW], [new Date(+NOW + 1)]]);
      expect(log).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it('goes on during a demo, without notices', async () => {
    clock.set(vn('2026-12-22 08:00'), 0);
    serve(tuoitre, [{ slug: 'a' }]);
    const { call } = setup(new ScriptedLlm([report()]), tuoitre);
    expect((await call('POST', '/ops/ingest/run', { source: 'tuoitre' })).body.detail).toBe('1 published');
    expect(events).toEqual([]);
    expect(await db.select().from(incidents)).toMatchObject([{ announcedAt: NOW }]);
  });

  it('says so when nothing is new, and fails when the feed cannot be read', async () => {
    serve(tuoitre, []);
    const { call } = setup(new ScriptedLlm([]), tuoitre);
    expect((await call('POST', '/ops/ingest/run', { source: 'tuoitre' })).body.detail).toBe('nothing new');
    pages.delete(tuoitre.url);
    expect(await call('POST', '/ops/ingest/run', { source: 'tuoitre' })).toMatchObject({ status: 502, body: { error: { code: 'INGEST_FAILED' } } });
  });

  it('retracts an incident and tells open apps to read again', async () => {
    serve(tuoitre, [{ slug: 'a' }]);
    const { call } = setup(new ScriptedLlm([report()]), tuoitre);
    await call('POST', '/ops/ingest/run', { source: 'tuoitre' });
    const { news } = (await call('GET', '/ops/ingest/status')).body;
    expect(news).toMatchObject([{ source: 'Tuổi Trẻ', status: 'published', title: TITLE, incidentId: expect.any(String) }]);
    events.length = 0;

    const { incidentId } = news[0];
    expect(await call('POST', '/ops/ingest/retract', { incidentId })).toEqual({ status: 200, body: { incidentId, retracted: true } });
    expect(events).toMatchObject([{ type: 'clock', clock: { demo: false } }]);
    expect((await call('GET', '/incidents')).body).toEqual([]);
    expect((await call('GET', '/trains/SE3/live')).body).toMatchObject({ delayMin: 0 });

    events.length = 0;
    for (const id of [incidentId, 'nope']) {
      expect(await call('POST', '/ops/ingest/retract', { incidentId: id })).toMatchObject({
        status: 404,
        body: { error: { code: 'INCIDENT_NOT_FOUND' } },
      });
    }
    for (const body of [undefined, {}, { incidentId: '' }]) {
      expect(await call('POST', '/ops/ingest/retract', body)).toMatchObject({ status: 400, body: { error: { code: 'INVALID_BODY' } } });
    }
    expect(events).toEqual([]);
  });
});

describe('parseNewsMode', () => {
  it('is off unless told otherwise, and warns about anything unknown', () => {
    const warn = vi.fn();
    expect([undefined, '', 'off', 'shadow', ' on '].map((v) => parseNewsMode(v, warn))).toEqual(['off', 'off', 'off', 'shadow', 'on']);
    expect(warn).not.toHaveBeenCalled();
    expect(parseNewsMode('true', warn)).toBe('off');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('newsModel', () => {
  it('is the own model of the news agent, else that of the assistant', () => {
    expect(newsModel({ GEMINI_MODEL: 'a', GEMINI_MODEL_NEWS: ' b ' })).toBe('b');
    for (const unset of [undefined, '', ' ']) expect(newsModel({ GEMINI_MODEL: 'a', GEMINI_MODEL_NEWS: unset })).toBe('a');
    expect(newsModel({})).toBeUndefined();
  });
});

describe('printable', () => {
  it('removes what could steer a terminal', () => {
    expect(printable('Sạt lở\u001b[2J\u009b1m\r\nga\u202e Huế')).toBe('Sạt lở [2J 1m ga Huế');
  });
});

