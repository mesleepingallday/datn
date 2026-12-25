/**
 * One real Gemini call with a tool. Skipped unless GEMINI_LIVE is set; needs
 * GEMINI_API_KEY and GEMINI_MODEL, e.g. from apps/api/.env:
 *   GEMINI_LIVE=1 node --env-file=apps/api/.env node_modules/vitest/vitest.mjs run apps/api/test/assistant-gemini.live.test.ts
 * It declares the real tools (toolDecls, the zod-generated JSON schemas), so it also
 * proves Gemini accepts those schemas.
 */
import type { Train } from '@vr/core';
import { createDb, migrate, seedDataset, type StationInput } from '@vr/db';
import { describe, expect, it } from 'vitest';
import { runAgent, type AgentEvent } from '../src/assistant/agent';
import { geminiFromEnv } from '../src/assistant/gemini';
import type { LlmEvent, LlmMessage } from '../src/assistant/llm';
import { toolDecls } from '../src/assistant/tools';

const stations: StationInput[] = [
  { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', province: 'Hà Nội', lat: 21.0245, lng: 105.8412, facilities: [] },
  { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', province: 'Đà Nẵng', lat: 16.0718, lng: 108.2093, facilities: [], aliases: ['Central'] },
  { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', province: 'TP. Hồ Chí Minh', lat: 10.782, lng: 106.6772, facilities: [] },
];

const trains: Train[] = [
  {
    code: 'SE1',
    nameVi: 'Thống Nhất SE1',
    nameEn: 'Reunification SE1',
    lineId: 'BN',
    operatingDays: 127,
    stops: [
      { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 19 * 60, km: 0 },
      { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: 8 * 60, depMin: 8 * 60 + 10, km: 791 },
      { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: 5 * 60, depMin: null, km: 1726 },
    ],
  },
];

describe.skipIf(!process.env.GEMINI_LIVE)('Gemini live', () => {
  it('calls a tool, then answers from its result', { timeout: 90_000 }, async () => {
    const llm = geminiFromEnv(process.env);
    if (!llm) throw new Error('GEMINI_API_KEY is not set');
    const tools = toolDecls();
    const system = 'You answer questions about Vietnam trains. Always use the tools for facts. Reply in one short sentence.';
    const messages: LlmMessage[] = [{ role: 'user', parts: [{ type: 'text', text: 'When does train SE1 depart?' }] }];

    const first: LlmEvent[] = [];
    for await (const e of llm.stream({ system, messages, tools, maxOutputTokens: 2048 })) first.push(e);
    const call = first.find((e) => e.type === 'tool_call');
    expect(['search_trains', 'get_train']).toContain(call?.type === 'tool_call' ? call.name : undefined);
    const end = first.at(-1);
    expect(end?.type).toBe('end');
    if (call?.type !== 'tool_call' || end?.type !== 'end') return;

    messages.push({ role: 'model', parts: [call], raw: structuredClone(end.raw) });
    messages.push({
      role: 'user',
      parts: [{ type: 'tool_result', id: call.id, name: call.name, result: { code: 'SE1', from: 'Hà Nội', to: 'Sài Gòn', departs: '19:25' } }],
    });

    let text = '';
    for await (const e of llm.stream({ system, messages, tools, maxOutputTokens: 2048 })) {
      if (e.type === 'text') text += e.delta;
    }
    expect(text).toContain('19:25');

    // The agent's final round: tools stay declared (the history holds a call) but calls are forbidden.
    let forced = '';
    const forcedCalls: LlmEvent[] = [];
    for await (const e of llm.stream({ system, messages, tools, toolMode: 'none', maxOutputTokens: 2048 })) {
      if (e.type === 'text') forced += e.delta;
      if (e.type === 'tool_call') forcedCalls.push(e);
    }
    expect(forced.trim()).not.toBe('');
    expect(forcedCalls).toEqual([]);
  });

  it('runs the agent loop against a seeded database', { timeout: 120_000 }, async () => {
    const llm = geminiFromEnv(process.env);
    if (!llm) throw new Error('GEMINI_API_KEY is not set');
    const db = await createDb('pglite:memory');
    await migrate(db);
    await seedDataset(db, { stations, trains });

    const events: AgentEvent[] = [];
    for await (const e of runAgent({
      llm,
      db,
      history: [{ role: 'user', text: 'Tàu SE1 khởi hành từ Hà Nội lúc mấy giờ?' }],
      lang: 'vi',
      now: new Date('2026-12-01T18:30:00Z'),
      demo: false,
      publishesNews: true,
    })) {
      events.push(e);
    }

    expect(events.some((e) => e.type === 'tool' && e.phase === 'start')).toBe(true);
    expect(events.some((e) => e.type === 'tool' && e.phase === 'end')).toBe(true);
    const text = events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('');
    expect(text.trim()).not.toBe('');
    expect(events.at(-1)).toEqual({ type: 'done' });
  });
});
