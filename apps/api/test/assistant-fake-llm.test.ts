import { describe, expect, it } from 'vitest';
import { ScriptedLlm } from '../src/assistant/fake-llm';
import { LlmError, type LlmEvent, type LlmRequest } from '../src/assistant/llm';

const req = (text: string): LlmRequest => ({
  system: 'sys',
  messages: [{ role: 'user', parts: [{ type: 'text', text }] }],
  tools: [{ name: 'get_train', description: 'd', parameters: { type: 'object', properties: {} } }],
  maxOutputTokens: 256,
});

async function collect(it: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const out: LlmEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('ScriptedLlm', () => {
  it('plays steps in order and appends end when absent', async () => {
    const llm = new ScriptedLlm([
      [{ type: 'tool_call', id: 'c1', name: 'get_train', args: { code: 'SE1' } }],
      [{ type: 'text', delta: 'Tàu ' }, { type: 'text', delta: 'SE1' }, { type: 'end', raw: 'r' }],
    ]);
    expect(await collect(llm.stream(req('a')))).toEqual([
      { type: 'tool_call', id: 'c1', name: 'get_train', args: { code: 'SE1' } },
      { type: 'end' },
    ]);
    expect(await collect(llm.stream(req('b')))).toEqual([
      { type: 'text', delta: 'Tàu ' },
      { type: 'text', delta: 'SE1' },
      { type: 'end', raw: 'r' },
    ]);
  });

  it('records every request', async () => {
    const llm = new ScriptedLlm([[], []]);
    await collect(llm.stream(req('first')));
    await collect(llm.stream(req('second')));
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]).toEqual(req('second'));
  });

  it('snapshots requests so later mutation does not change them', async () => {
    const llm = new ScriptedLlm([[]]);
    const r = req('x');
    await collect(llm.stream(r));
    r.messages.push({ role: 'model', parts: [{ type: 'text', text: 'later' }] });
    expect(llm.requests[0]!.messages).toHaveLength(1);
  });

  it('throws an LlmError step', async () => {
    const llm = new ScriptedLlm([new LlmError('RATE_LIMITED', 'quota')]);
    const err = await collect(llm.stream(req('x'))).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err).toMatchObject({ code: 'RATE_LIMITED', message: 'quota' });
    expect(llm.requests).toHaveLength(1);
  });

  it('throws a clear error when called more times than steps', async () => {
    const llm = new ScriptedLlm([[]]);
    await collect(llm.stream(req('x')));
    await expect(collect(llm.stream(req('y')))).rejects.toThrow(/ScriptedLlm: no step left for call 2 \(1 scripted\)/);
  });
});

describe('LlmError', () => {
  it('is an Error with a code and name', () => {
    const e = new LlmError('UNAVAILABLE', 'down');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('LlmError');
    expect(e.code).toBe('UNAVAILABLE');
  });
});
