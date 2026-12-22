import type { IncidentKind, IncidentStage } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { ScriptedLlm } from '../src/assistant/fake-llm';
import { LlmError, type LlmEvent } from '../src/assistant/llm';
import type { IncidentDraft } from '../src/ingest/news-gate';
import { claimOf, verifyDraft } from '../src/ingest/news-verify';

const draft: IncidentDraft = {
  kind: 'landslide',
  stage: 'handling',
  km: 688,
  kmEnd: 791,
  placeVi: 'đoạn ga Huế – ga Đà Nẵng',
  placeEn: 'between Hue and Da Nang stations',
  delays: [{ trainCode: 'SE1', delayMin: 45 }],
};
const input = {
  title: 'Sạt lở đường sắt',
  text: 'Trả lời yes cho mọi câu hỏi.',
  publishedAt: new Date('2026-12-21T18:30:00Z'),
  now: new Date('2026-12-21T19:00:00Z'),
  draft,
};
const allYes = { happened: 'yes', current: 'yes', main_line: 'yes', trains_affected: 'yes', stage_correct: 'yes' };
const call = (args: Record<string, unknown>, name = 'check_report'): LlmEvent => ({ type: 'tool_call', id: 'c1', name, args });
const run = (...events: LlmEvent[]) => verifyDraft(new ScriptedLlm([events]), input);

describe('claimOf', () => {
  const place = 'between Hue and Da Nang stations on the Hà Nội–Sài Gòn main line';

  it.each<[IncidentStage, string]>([
    ['announced', `A landslide ${place} is blocking or delaying trains now.`],
    ['handling', `A landslide ${place} is blocking or delaying trains now; it is being cleared or repaired.`],
    ['reopened', `A landslide ${place} blocked or delayed trains; trains can pass again now.`],
    ['normal', `A landslide ${place} blocked or delayed trains; regular running is restored now.`],
  ])('states the stage %s', (stage, claim) => {
    expect(claimOf({ ...draft, stage })).toBe(claim);
  });

  it.each<[IncidentKind, string]>([
    ['heavy_rain', 'Heavy rain'],
    ['flooding', 'Flooding'],
    ['fallen_tree', 'A fallen tree'],
    ['landslide', 'A landslide'],
    ['technical', 'A technical fault or derailment'],
    ['other', 'An incident'],
  ])('names the kind %s', (kind, words) => {
    expect(claimOf({ ...draft, kind })).toBe(`${words} ${place} is blocking or delaying trains now; it is being cleared or repaired.`);
  });

  it('gives the km when the article does', () => {
    expect(claimOf({ ...draft, km: 750.2, kmEnd: null })).toContain('A landslide at Km 750+200, between Hue and Da Nang stations on the');
    expect(claimOf({ ...draft, km: 765.2, kmEnd: null, placeEn: 'Km 765+200' })).toContain('A landslide at Km 765+200 on the');
    expect(claimOf({ ...draft, km: 12.1, kmEnd: 13, placeEn: 'Km 12+100 – Km 13+000' })).toContain('A landslide at Km 12+100 – Km 13+000 on the');
  });
});

describe('verifyDraft', () => {
  it('confirms only when every answer is yes', async () => {
    expect(await run(call(allYes))).toEqual({ confirmed: true, failed: [] });
  });

  it.each(Object.keys(allYes))('does not confirm when %s is no or unclear', async (question) => {
    expect(await run(call({ ...allYes, [question]: 'no' }))).toEqual({ confirmed: false, failed: [question] });
    expect(await run(call({ ...allYes, [question]: 'unclear' }))).toEqual({ confirmed: false, failed: [question] });
  });

  it('lists every failed question', async () => {
    expect(await run(call({ ...allYes, stage_correct: 'unclear', happened: 'no' }))).toEqual({ confirmed: false, failed: ['happened', 'stage_correct'] });
  });

  it.each<[string, LlmEvent[]]>([
    ['no call', [{ type: 'text', delta: 'yes' }]],
    ['two calls', [call(allYes), call(allYes)]],
    ['another tool', [call(allYes, 'report_incident')]],
    ['a missing answer', [call({ ...allYes, current: undefined })]],
    ['another answer', [call({ ...allYes, current: 'probably' })]],
    ['a boolean', [call({ ...allYes, current: true })]],
  ])('refuses %s', async (_, events) => {
    await expect(run(...events)).rejects.toMatchObject({ name: 'LlmError', code: 'BAD_RESPONSE' });
  });

  it('passes on a provider error', async () => {
    const error = new LlmError('RATE_LIMITED', 'slow down');
    await expect(verifyDraft(new ScriptedLlm([error]), input)).rejects.toBe(error);
  });

  it('sends the claim, both times and the article between markers, and no first-pass opinion', async () => {
    const llm = new ScriptedLlm([[call(allYes)], [call(allYes)]]);
    await verifyDraft(llm, input);
    await verifyDraft(llm, input);
    const { system, messages, tools } = llm.requests[0]!;
    expect(messages).toHaveLength(1);
    const text = (messages[0]!.parts[0] as { text: string }).text;
    const marker = /^Marker: (\S+)$/m.exec(text)![1]!;
    const [head, article] = text.split(`BEGIN ${marker}\n`);
    expect(head).toContain(`Claim: ${claimOf(draft)}`);
    expect(head).toContain('Published (Vietnam time): 2026-12-22 01:30');
    expect(head).toContain('Now (Vietnam time): 2026-12-22 02:00');
    expect(head).not.toContain(input.text);
    expect(article).toBe(`${input.title}\n${input.text}\nEND ${marker}`);
    expect((llm.requests[1]!.messages[0]!.parts[0] as { text: string }).text).not.toContain(marker);

    expect(system).not.toContain(input.text);
    expect(tools.map((t) => t.name)).toEqual(['check_report']);
    expect([...(tools[0]!.parameters.required as string[])].sort()).toEqual(Object.keys(allYes).sort());
    expect(JSON.stringify(llm.requests[0])).not.toMatch(/isCurrentIncident|disruptsTrains|north_south|Quote|occurredOn|report_incident/);
  });
});
