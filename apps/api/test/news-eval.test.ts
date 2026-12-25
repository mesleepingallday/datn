// The accuracy set of the news agent: its shape, its scoring and its flow. No network, no model.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ScriptedLlm } from '../src/assistant/fake-llm';
import { LlmError, type LlmEvent } from '../src/assistant/llm';
import type { FetchText } from '../src/ingest/http';
import {
  articleInput, hostsFor, kmError, MAX_EXCERPT, northSouth, paced, pageReader, readCases, report, resultStore, runEval, score, sentenceInput,
  type ArticleCase, type EvalInput, type Outcome,
} from './news-eval';
import { extraction } from './news-fixtures';

const { articles, sentences } = readCases();
const incidents = articles.filter((c) => c.expected.publish);
let network: Awaited<ReturnType<typeof northSouth>>;
beforeAll(async () => {
  network = await northSouth();
});

describe('data/eval/news/cases.json', () => {
  it('has 15 incidents, 15 articles to reject, and 20 sentences of each', () => {
    expect([incidents.length, articles.length - incidents.length]).toEqual([15, 15]);
    const reports = sentences.filter((c) => c.expected.publish);
    expect([reports.length, sentences.length - reports.length]).toEqual([20, 20]);
  });

  it('holds every kind and stage, and every reason to reject', () => {
    const seen = articles.map((c) => c.expected);
    expect(new Set(seen.flatMap((e) => (e.publish ? [e.kind] : [])))).toEqual(
      new Set(['heavy_rain', 'flooding', 'fallen_tree', 'landslide', 'technical', 'other']),
    );
    expect(new Set(seen.flatMap((e) => (e.publish ? [e.stage] : [])))).toEqual(new Set(['announced', 'handling', 'reopened', 'normal']));
    expect(new Set(seen.flatMap((e) => (e.publish ? [] : [e.why])))).toEqual(
      new Set(['trial', 'retrospective', 'metro', 'other_line', 'accident_no_delay', 'tickets', 'drill', 'statistics_or_plan', 'near_miss']),
    );
  });

  it('has unique ids and urls, on hosts that the agent may read', () => {
    const ids = [...articles, ...sentences].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(articles.map((c) => c.url)).size).toBe(articles.length);
    for (const { url } of articles) expect(hostsFor(url), url).toContain(new URL(url).hostname);
  });

  it('holds a short excerpt and never a full article', () => {
    for (const { id, excerpt } of articles) expect(excerpt.length, id).toBeLessThanOrEqual(MAX_EXCERPT);
    expect(MAX_EXCERPT).toBe(400);
  });

  it('places every incident on the line', () => {
    const last = network.line.at(-1)!.km;
    for (const { id, expected } of incidents) {
      if (!expected.publish) continue;
      expect(expected.km, id).toBeGreaterThan(0);
      expect(expected.kmEnd ?? expected.km, id).toBeGreaterThanOrEqual(expected.km);
      expect(expected.kmEnd ?? expected.km, id).toBeLessThan(last);
    }
  });
});

describe('data/eval/news/holdout.json', () => {
  it('has the same shape, short excerpts, and no article of the main set', () => {
    const held = readCases('holdout').articles;
    const used = new Set(articles.flatMap((c) => [c.id, c.url]));
    expect(held.length).toBeGreaterThan(0);
    for (const c of held) {
      expect(c.excerpt.length, c.id).toBeLessThanOrEqual(MAX_EXCERPT);
      expect([used.has(c.id), used.has(c.url)], c.id).toEqual([false, false]);
      expect(hostsFor(c.url), c.url).toContain(new URL(c.url).hostname);
    }
  });
});

describe('northSouth', () => {
  it('runs from Hà Nội to Sài Gòn, without the trains of other lines', () => {
    const { line, trainCodes, otherStations, otherTrainCodes } = network;
    expect([line[0]!.nameVi, line[0]!.km, line.at(-1)!.nameVi, line.at(-1)!.km]).toEqual(['Hà Nội', 0, 'Sài Gòn', 1726]);
    expect(trainCodes).toContain('SE1');
    expect(trainCodes).toContain('HĐ1');
    for (const code of ['SP3', 'SE29', 'SE30', 'SPT1']) {
      expect(trainCodes).not.toContain(code);
      expect(otherTrainCodes).toContain(code);
    }
    for (const code of trainCodes) expect(otherTrainCodes).not.toContain(code);
    expect(otherStations).toEqual(expect.arrayContaining(['Quy Nhơn', 'Phan Thiết', 'Gia Lâm', 'Hải Phòng']));
    for (const { nameVi } of line) expect(otherStations).not.toContain(nameVi);
  });
});

// ---- scoring ----

const place = (km: number, kmEnd: number | null = null) => ({ km, kmEnd });
const published = (km: number, kmEnd: number | null = null, stage: 'handling' | 'reopened' = 'handling'): Outcome => ({
  published: true, kind: 'landslide', stage, km, kmEnd, placeVi: '', delays: [],
});
const refused = (reason: string): Outcome => ({ published: false, reason });

const incident = (id: string, km: number): ArticleCase => ({
  id, url: `https://tuoitre.vn/${id}.htm`, title: id, publishedAt: '2026-12-22T12:00:00+07:00', excerpt: id,
  expected: { publish: true, kind: 'landslide', stage: 'handling', km, kmEnd: null }, note: 'made up',
});
const other = (id: string): ArticleCase => ({ ...incident(id, 0), expected: { publish: false, why: 'metro' } });

describe('kmError', () => {
  it('is the gap between the published place and the true one', () => {
    expect(kmError(place(765.2), place(765.2))).toBe(0);
    expect(kmError(place(765.2), place(770.3))).toBe(5.1);
    expect(kmError(place(1096), place(1066, 1126))).toBe(0);
    expect(kmError(place(1096), place(1000, 1090))).toBe(6);
    expect(kmError(place(928, 1096), place(1100))).toBe(4);
  });
});

describe('score', () => {
  const cases = [incident('near', 700), incident('far', 700), incident('missed', 700), other('wrong'), other('right')];
  const outcomes: Record<string, Outcome> = {
    near: published(705), far: published(705.1), missed: refused('no_location'), wrong: published(10), right: refused('other_line'),
  };

  it('counts an incident only within 5 km, and what is wrongly published against the precision', () => {
    expect(score(cases, outcomes)).toMatchObject({ rejectedPublished: 1, accepted: 1, published: 3, precision: 1 / 3, recall: 1 / 3, done: 5, goalsMet: false });
  });

  it('does not accept a line said to be open while it is closed', () => {
    expect(score([incident('a', 700)], { a: published(700, null, 'reopened') })).toMatchObject({ accepted: 0, wrongState: 1, precision: 0 });
    expect(score([incident('a', 700)], { a: published(700) })).toMatchObject({ accepted: 1, wrongState: 0 });
  });

  it('has no precision when nothing was published', () => {
    expect(score([incident('a', 700)], { a: refused('stale') })).toMatchObject({ precision: null, recall: 0 });
  });

  it('meets the goals with 0 wrong articles and 11 incidents, and not with 1 or with 10', () => {
    const set = [...Array.from({ length: 15 }, (_, i) => incident(`i${i}`, 700)), ...Array.from({ length: 15 }, (_, i) => other(`o${i}`))];
    const run = (good: number, wrong: number) =>
      score(set, Object.fromEntries(set.map((c, i) => [c.id, (i < 15 ? i < good : i - 15 < wrong) ? published(700) : refused('x')]))).goalsMet;
    expect([run(11, 0), run(10, 0), run(15, 1)]).toEqual([true, false, false]);
  });

  it('leaves out cases without a result', () => {
    expect(score(cases, { near: published(700) })).toMatchObject({ done: 1, total: 5, accepted: 1 });
  });
});

// ---- the run ----

const call = (name: string, args: Record<string, unknown>): LlmEvent[] => [{ type: 'tool_call', id: 'c1', name, args }];
const yes = { happened: 'yes', current: 'yes', main_line: 'yes', trains_affected: 'yes', at_place: 'yes', stage_correct: 'yes' };
const text = 'Sạt lở tại Km 750+200 đường sắt Bắc - Nam.\nLực lượng chức năng đang khắc phục.';
const seen = { ...extraction, occurredOn: '', stationFrom: '', stationTo: '', locationQuote: 'Sạt lở tại Km 750+200 đường sắt Bắc - Nam.', stageQuote: 'Lực lượng chức năng đang khắc phục.', trains: [] };
const input = (id: string): EvalInput => ({ id, read: async () => ({ title: 'Sạt lở đường sắt', text, publishedAt: new Date('2026-12-22T12:00:00+07:00'), from: 'page' }) });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'news-eval-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('runEval', () => {
  const inputs = ['good', 'gate', 'verify', 'late'].map(input);
  const run = (llm: ScriptedLlm, version = 'v1') => runEval({ llm, inputs, network, store: resultStore(join(dir, 'r.jsonl')), version });

  it('stops at the first refusal, ends cleanly on a quota error, and resumes after the finished cases', async () => {
    const first = new ScriptedLlm([
      call('report_incident', seen),
      call('check_report', yes),
      call('report_incident', { ...seen, line: 'other' }),
      call('report_incident', seen),
      call('check_report', { ...yes, current: 'no', stage_correct: 'unclear' }),
      call('report_incident', seen),
      new LlmError('RATE_LIMITED', 'quota'),
    ]);
    const stopped = await run(first);
    expect(first.requests).toHaveLength(7);
    expect(stopped).toMatchObject({ stopped: 'RATE_LIMITED', left: 1 });
    expect(Object.keys(stopped.rows)).toEqual(['good', 'gate', 'verify']);
    expect(stopped.rows.good!.outcome).toMatchObject({ published: true, stage: 'handling', km: 750.2, kmEnd: null });
    expect(stopped.rows.gate!.outcome).toEqual({ published: false, reason: 'other_line' });
    expect(stopped.rows.verify!.outcome).toEqual({ published: false, reason: 'not_confirmed:current,stage_correct' });

    const second = new ScriptedLlm([call('report_incident', { ...seen, isCurrentIncident: false })]);
    const finished = await run(second);
    expect(second.requests).toHaveLength(1);
    expect(finished).toMatchObject({ stopped: null, left: 0 });
    expect(finished.rows.good).toEqual(stopped.rows.good);
    expect(finished.rows.late!.outcome).toEqual({ published: false, reason: 'not_incident' });
  });

  it('shows the finished cases also when it stops before their turn', async () => {
    const store = resultStore(join(dir, 'r.jsonl'));
    const refuse = call('report_incident', { ...seen, line: 'other' });
    await runEval({ llm: new ScriptedLlm([refuse]), inputs: inputs.slice(3), network, store, version: 'v1' });
    const { rows, stopped, left } = await run(new ScriptedLlm([refuse, new LlmError('UNAVAILABLE', 'down')]));
    expect([Object.keys(rows).sort(), stopped, left]).toEqual([['good', 'late'], 'UNAVAILABLE', 2]);
  });

  it('measures again when the code or the text has changed', async () => {
    const refuse = () => new ScriptedLlm(inputs.map(() => call('report_incident', { ...seen, line: 'other' })));
    await run(refuse());
    const again = refuse();
    await run(again, 'v2');
    expect(again.requests).toHaveLength(4);
    const same = refuse();
    await run(same, 'v2');
    expect(same.requests).toHaveLength(0);
  });

  it('asks again once after an answer that is not valid, then counts the article as not published', async () => {
    const bad = call('unknown_tool', {});
    const llm = new ScriptedLlm([bad, call('report_incident', { ...seen, line: 'other' }), bad, bad]);
    const { rows } = await runEval({ llm, inputs: inputs.slice(0, 2), network, store: resultStore(join(dir, 'r.jsonl')), version: 'v1' });
    expect(rows.good!.outcome).toEqual({ published: false, reason: 'other_line' });
    expect(rows.gate!.outcome).toEqual({ published: false, reason: 'llm:BAD_RESPONSE' });
  });

  it('names the fields that were not valid', async () => {
    const bad = call('report_incident', { ...seen, line: 'north', stageQuote: 'a'.repeat(301) });
    const { rows } = await runEval({ llm: new ScriptedLlm([bad, bad]), inputs: inputs.slice(0, 1), network, store: resultStore(join(dir, 'r.jsonl')), version: 'v1' });
    expect(rows.good!.outcome).toEqual({ published: false, reason: 'llm:BAD_RESPONSE:line,stageQuote' });
  });
});

describe('paced', () => {
  it('spaces the calls evenly and counts them', async () => {
    let now = 0;
    const waits: number[] = [];
    const clock = { now: () => now, sleep: async (ms: number) => void (waits.push(ms), (now += ms)) };
    const llm = paced(new ScriptedLlm([[], [], []]), 10, clock);
    for (const spent of [1000, 9000, 0]) {
      for await (const _ of llm.stream({ system: '', messages: [], tools: [], maxOutputTokens: 1 }));
      now += spent;
    }
    expect(waits).toEqual([5000]);
    expect(llm.calls).toBe(3);
  });
});

describe('the text of a case', () => {
  const page = '<h1>Tin</h1><div class="detail-content" itemprop="articleBody"><p>Toàn văn.</p></div>';
  const c = incident('page', 700);
  const reader = (fetchText: FetchText) => pageReader({ dir, fetchText, sleep: async () => {} });

  it('is the full article, fetched once and then read from the cache', async () => {
    const urls: string[] = [];
    const read = reader(async (url, hosts) => {
      urls.push(url);
      expect(hosts).toContain('tuoitre.vn');
      return page;
    });
    for (let i = 0; i < 2; i++) expect(await articleInput(c, read).read()).toMatchObject({ title: 'page', text: 'Toàn văn.', from: 'page' });
    expect(urls).toEqual([c.url]);
  });

  it('falls back to the excerpt when the page cannot be read, and does not keep that page', async () => {
    let fetches = 0;
    const read = reader(async () => (fetches++, '<h1>Không tìm thấy trang</h1>'));
    for (let i = 0; i < 2; i++) expect(await articleInput(c, read).read()).toMatchObject({ text: c.excerpt, from: 'excerpt' });
    expect(fetches).toBe(2);
  });

  it('of a sentence case is its sentences', async () => {
    const { title, text: body, from } = await sentenceInput(sentences.find((s) => s.sentences.length === 2)!).read();
    expect(title).not.toBe('');
    expect(body.split('\n')).toHaveLength(2);
    expect(from).toBe('sentences');
  });
});

describe('report', () => {
  it('has one line per case, then the totals', () => {
    const cases = [incident('near', 700), other('wrong'), incident('waiting', 700)];
    const row = (outcome: Outcome, from: 'page' | 'excerpt' = 'page') => ({ key: 'k', id: '', from, calls: 2, outcome });
    const out = report({
      model: 'some-model', calls: 4, stopped: 'RATE_LIMITED', left: 1,
      articles: cases, sentences: [], rows: { near: row(published(703, null, 'reopened'), 'excerpt'), wrong: row(published(10)) },
    });
    expect(out).toMatch(/near .*published.*km error 3.*reopened, expected handling.*EXCERPT/);
    expect(out).toMatch(/wrong .*reject \(metro\).*published/);
    expect(out).toMatch(/waiting .*not run/);
    expect(out).toContain('Rejected articles published: 1 of 1');
    expect(out).toContain('some-model');
    expect(out).toMatch(/Stopped by RATE_LIMITED: 1 case left/);
  });
});
