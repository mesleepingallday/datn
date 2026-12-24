// The steps from an article to a draft: the second try, and nothing more than that.
import { describe, expect, it } from 'vitest';
import { ScriptedLlm } from '../src/assistant/fake-llm';
import type { LlmEvent } from '../src/assistant/llm';
import type { Extraction } from '../src/ingest/news-extract';
import { readNews } from '../src/ingest/news-read';
import { extraction, line, otherStations } from './news-fixtures';

const now = new Date('2026-12-22T05:00:00Z');
const place = 'Sáng 22/12, đất đá sạt xuống tại Km 750+200, đoạn ga Huế - ga Đà Nẵng.';
const work = 'Lực lượng chức năng đang khắc phục.';
const article = { title: 'Sạt lở đường sắt Bắc - Nam', text: `${place} ${work}`, publishedAt: new Date(now.getTime() - 20 * 60_000) };
const network = { line, otherStations, trainCodes: new Set(['SE1', 'SE3']), otherTrainCodes: new Set(['SE29']) };

const seen = { ...extraction, locationQuote: place, stageQuote: work, trains: [] };
const report = (over: Partial<Extraction> = {}): LlmEvent[] => [{ type: 'tool_call', id: '1', name: 'report_incident', args: { ...seen, ...over } }];
const check = (over: Record<string, string> = {}): LlmEvent[] => [
  { type: 'tool_call', id: '2', name: 'check_report', args: { happened: 'yes', current: 'yes', trains_affected: 'yes', at_place: 'yes', main_line: 'yes', stage_correct: 'yes', ...over } },
];
const read = (llm: ScriptedLlm, stopping?: () => boolean) => readNews(llm, article, { ...network, dateOnly: false, now: () => now, stopping });
const tools = (llm: ScriptedLlm) => llm.requests.map((r) => r.tools[0]!.name);
const userOf = (llm: ScriptedLlm, i: number) => llm.requests[i]!.messages.flatMap((m) => m.parts).map((p) => ('text' in p ? p.text : '')).join();

describe('readNews', () => {
  it('asks twice when all is well', async () => {
    const llm = new ScriptedLlm([report(), check()]);
    expect(await read(llm)).toMatchObject({ reason: null, draft: { km: 750.2 }, extraction: { locationQuote: place } });
    expect(tools(llm)).toEqual(['report_incident', 'check_report']);
  });

  it.each([
    ['no_location', { locationQuote: work }, /^The sentence in locationQuote gives neither a km marker nor a station as the place\./],
    ['ungrounded', { stage: 'reopened' }, /^The sentence in stageQuote does not clearly say/],
    ['ungrounded', { locationQuote: 'Không có câu này' }, /^The text in locationQuote is not in the article/],
  ] as const)('tries once more after %s, and says what was wrong', async (_, over, hint) => {
    const llm = new ScriptedLlm([report(over), report(), check()]);
    expect(await read(llm)).toMatchObject({ reason: null, draft: { km: 750.2, stage: 'handling' } });
    expect(tools(llm)).toEqual(['report_incident', 'report_incident', 'check_report']);
    const [first, second] = [userOf(llm, 0), userOf(llm, 1)];
    expect(second).toMatch(hint);
    expect(second.split('\n')[0]).toMatch(/if none does, answer the same\.$/);
    // One line of ours, and the rest as before but for the marker, which is new each time.
    const withoutMarker = (s: string) => s.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'MARKER');
    expect(withoutMarker(second.slice(second.indexOf('\n') + 1))).toBe(withoutMarker(first));
    expect(llm.requests[1]!.system).toBe(llm.requests[0]!.system);
    for (const words of [article.title, place, work, 'Không có câu này']) expect(second.split('\n')[0]).not.toContain(words);
  });

  it('tries once more when the quoted place is on another line, but not when the title is', async () => {
    const branch = 'Đơn vị phong tỏa đường sắt giữa ga Diêu Trì và ga Quy Nhơn.';
    const text = `${branch} ${place} ${work}`;
    const elsewhere = report({ locationQuote: branch, stationFrom: 'Diêu Trì', stationTo: 'Quy Nhơn' });
    const llm = new ScriptedLlm([elsewhere, report(), check()]);
    expect(await readNews(llm, { ...article, text }, { ...network, dateOnly: false, now: () => now })).toMatchObject({ reason: null, draft: { km: 750.2 } });
    expect(userOf(llm, 1)).toMatch(/^The sentence in locationQuote gives a place on another railway line\./);

    const titled = new ScriptedLlm([elsewhere, report()]);
    const other = { ...article, text, title: 'Sạt lở đường sắt Hà Nội - Lào Cai' };
    expect(await readNews(titled, other, { ...network, dateOnly: false, now: () => now })).toMatchObject({ reason: 'other_line' });
    expect(titled.requests).toHaveLength(1);
  });

  describe('after a quoted place on another line', () => {
    const branch = 'Cây đổ chắn đường sắt giữa ga Diêu Trì và ga Quy Nhơn.';
    const elsewhere = report({ locationQuote: branch, stationFrom: 'Diêu Trì', stationTo: 'Quy Nhơn' });
    const readAll = (llm: ScriptedLlm, opened = '') =>
      readNews(llm, { ...article, text: `${branch} ${place} ${work} ${opened}` }, { ...network, dateOnly: false, now: () => now });
    const mainLine = (llm: ScriptedLlm) => (llm.requests.at(-1)!.tools[0]!.parameters as { properties: Record<string, { description: string }> }).properties.main_line!.description;

    it('does not tell the second reading that the station is of the main line', async () => {
      const llm = new ScriptedLlm([elsewhere, report(), check()]);
      expect(await readAll(llm)).toMatchObject({ reason: null });
      expect(mainLine(llm)).not.toContain('known fact');
      const usual = new ScriptedLlm([report(), check()]);
      await readAll(usual);
      expect(mainLine(usual)).toContain('known fact');
    });

    it('refuses a line that is open again', async () => {
      const opened = 'Đường sắt đã thông tuyến lúc 9h.';
      const again = report({ stage: 'reopened', stageQuote: opened });
      const llm = new ScriptedLlm([elsewhere, again, check()]);
      expect(await readAll(llm, opened)).toMatchObject({ reason: 'other_line', draft: null });
      expect(llm.requests).toHaveLength(2);
      const usual = new ScriptedLlm([again, check({ already_open: 'yes', fully_open: 'yes', still_open: 'yes', same_place: 'yes' })]);
      expect(await readAll(usual, opened)).toMatchObject({ reason: null, draft: { stage: 'reopened' } });
    });
  });

  it('never merges two answers, and never tries a third time', async () => {
    const llm = new ScriptedLlm([report({ locationQuote: work }), report({ stageQuote: 'Không có câu này' }), report()]);
    expect(await read(llm)).toMatchObject({ reason: 'ungrounded', draft: null, extraction: { locationQuote: place, stageQuote: 'Không có câu này' } });
    expect(llm.requests).toHaveLength(2);
  });

  it.each([
    ['not_incident', { isCurrentIncident: false }],
    ['no_disruption', { disruptsTrains: false }],
    ['other_line', { line: 'other' }],
    ['stale', { occurredOn: '2026-12-01' }],
  ] as const)('does not try again after %s', async (reason, over) => {
    const llm = new ScriptedLlm([report(over), report()]);
    expect(await read(llm)).toMatchObject({ reason, draft: null });
    expect(llm.requests).toHaveLength(1);
  });

  it('does not try again when the second reading does not confirm', async () => {
    const llm = new ScriptedLlm([report(), check({ current: 'no' }), report()]);
    expect(await read(llm)).toMatchObject({ reason: 'not_confirmed:current', draft: { km: 750.2 } });
    expect(llm.requests).toHaveLength(2);
  });

  it('stops between two questions when told to', async () => {
    for (const first of [report(), report({ locationQuote: work })]) {
      const llm = new ScriptedLlm([first, report(), check()]);
      expect(await read(llm, () => true)).toBeNull();
      expect(llm.requests).toHaveLength(1);
    }
  });
});
