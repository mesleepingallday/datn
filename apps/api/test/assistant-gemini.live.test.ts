/**
 * One real Gemini call with a tool. Skipped unless GEMINI_LIVE is set; needs
 * GEMINI_API_KEY and GEMINI_MODEL, e.g. from apps/api/.env:
 *   GEMINI_LIVE=1 node --env-file=apps/api/.env node_modules/vitest/vitest.mjs run apps/api/test/assistant-gemini.live.test.ts
 */
import { describe, expect, it } from 'vitest';
import { geminiFromEnv } from '../src/assistant/gemini';
import type { LlmEvent, LlmMessage } from '../src/assistant/llm';

describe.skipIf(!process.env.GEMINI_LIVE)('Gemini live', () => {
  it('calls a tool, then answers from its result', { timeout: 90_000 }, async () => {
    const llm = geminiFromEnv(process.env);
    if (!llm) throw new Error('GEMINI_API_KEY is not set');
    const tools = [
      {
        name: 'get_train',
        description: 'Look up a Vietnam Railways train by its code, e.g. SE1. Returns its route and departure time.',
        parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
      },
    ];
    const system = 'You answer questions about Vietnam trains. Always use the tools for facts. Reply in one short sentence.';
    const messages: LlmMessage[] = [{ role: 'user', parts: [{ type: 'text', text: 'When does train SE1 depart?' }] }];

    const first: LlmEvent[] = [];
    for await (const e of llm.stream({ system, messages, tools, maxOutputTokens: 2048 })) first.push(e);
    const call = first.find((e) => e.type === 'tool_call');
    expect(call).toMatchObject({ name: 'get_train', args: { code: 'SE1' } });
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
});
