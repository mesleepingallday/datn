import { ApiError, FinishReason, FunctionCallingConfigMode, ThinkingLevel } from '@google/genai';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  createGeminiLlm,
  geminiFromEnv,
  toGeminiContents,
  toGeminiTools,
  type GeminiChunk,
  type GeminiStreamClient,
} from '../src/assistant/gemini';
import { LlmError, type LlmEvent, type LlmRequest } from '../src/assistant/llm';

const req = (over: Partial<LlmRequest> = {}): LlmRequest => ({
  system: 'sys',
  messages: [{ role: 'user', parts: [{ type: 'text', text: 'Tàu SE1?' }] }],
  tools: [{ name: 'get_train', description: 'Train details', parameters: { type: 'object', properties: {} } }],
  maxOutputTokens: 256,
  ...over,
});

async function collect(src: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const out: LlmEvent[] = [];
  for await (const e of src) out.push(e);
  return out;
}

/** A stub SDK client that streams the given chunks and records each request. */
function stub(chunks: GeminiChunk[] | (() => Promise<AsyncIterable<GeminiChunk>>)) {
  const calls: unknown[] = [];
  const client: GeminiStreamClient = {
    generateContentStream(params) {
      calls.push(params);
      if (typeof chunks === 'function') return chunks();
      return Promise.resolve(
        (async function* () {
          for (const c of chunks) yield c;
        })(),
      );
    },
  };
  return { client, calls };
}

const chunk = (...parts: Record<string, unknown>[]): GeminiChunk => ({
  candidates: [{ content: { role: 'model', parts } }],
});

async function failWith(err: unknown): Promise<LlmError> {
  const { client } = stub(() => Promise.reject(err));
  const llm = createGeminiLlm({ apiKey: 'k', model: 'm', client });
  try {
    await collect(llm.stream(req()));
  } catch (e) {
    expect(e).toBeInstanceOf(LlmError);
    return e as LlmError;
  }
  throw new Error('expected the stream to fail');
}

let errorSpy: MockInstance;
let warnSpy: MockInstance;
beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

const configOf = (calls: unknown[]) => (calls[0] as { config: Record<string, unknown> }).config;

describe('createGeminiLlm stream', () => {
  it('streams text deltas and ends with the whole model turn as raw', async () => {
    const { client, calls } = stub([chunk({ text: 'Tàu ' }), chunk({ text: 'SE1' })]);
    const llm = createGeminiLlm({ apiKey: 'k', model: 'gemini-x', client });
    const events = await collect(llm.stream(req()));
    expect(events).toEqual([
      { type: 'text', delta: 'Tàu ' },
      { type: 'text', delta: 'SE1' },
      { type: 'end', raw: { role: 'model', parts: [{ text: 'Tàu ' }, { text: 'SE1' }] } },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      model: 'gemini-x',
      contents: [{ role: 'user', parts: [{ text: 'Tàu SE1?' }] }],
      config: {
        systemInstruction: 'sys',
        maxOutputTokens: 256,
        tools: [
          {
            functionDeclarations: [
              { name: 'get_train', description: 'Train details', parametersJsonSchema: { type: 'object', properties: {} } },
            ],
          },
        ],
      },
    });
  });

  it('omits tools when none are offered', async () => {
    const { client, calls } = stub([chunk({ text: 'ok' })]);
    await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req({ tools: [] })));
    expect(configOf(calls)).not.toHaveProperty('tools');
  });

  it("keeps tools declared but forbids calls when toolMode is 'none'", async () => {
    const { client, calls } = stub([chunk({ text: 'ok' })]);
    await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req({ toolMode: 'none' })));
    expect(configOf(calls).tools).toHaveLength(1);
    expect(configOf(calls).toolConfig).toEqual({ functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } });
  });

  it('sends no toolConfig in auto mode', async () => {
    const { client, calls } = stub([chunk({ text: 'ok' })]);
    await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req({ toolMode: 'auto' })));
    expect(configOf(calls)).not.toHaveProperty('toolConfig');
  });

  it('uses a low thinking level on gemini-3 models and a 512-token budget otherwise', async () => {
    const a = stub([chunk({ text: 'ok' })]);
    await collect(createGeminiLlm({ apiKey: 'k', model: 'gemini-3.8-flash', client: a.client }).stream(req()));
    expect(configOf(a.calls).thinkingConfig).toEqual({ thinkingLevel: ThinkingLevel.LOW });
    const b = stub([chunk({ text: 'ok' })]);
    await collect(createGeminiLlm({ apiKey: 'k', model: 'gemini-2.5-flash', client: b.client }).stream(req()));
    expect(configOf(b.calls).thinkingConfig).toEqual({ thinkingBudget: 512 });
  });

  it('ends normally but warns once when output stops at MAX_TOKENS', async () => {
    const { client } = stub([
      chunk({ text: 'Tàu ' }),
      { candidates: [{ content: { role: 'model', parts: [{ text: 'SE1' }] }, finishReason: FinishReason.MAX_TOKENS }] },
    ]);
    const events = await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req()));
    expect(events.map((e) => e.type)).toEqual(['text', 'text', 'end']);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.join(' '))).toContain('MAX_TOKENS');
  });

  it('skips thought parts but keeps them, and thought signatures, in raw', async () => {
    const thought = { text: 'thinking...', thought: true };
    const call = { functionCall: { id: 'fc-1', name: 'get_train', args: { code: 'SE1' } }, thoughtSignature: 'c2lnLTE=' };
    const { client } = stub([chunk(thought), chunk(call)]);
    const events = await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req()));
    expect(events).toEqual([
      { type: 'tool_call', id: 'fc-1', name: 'get_train', args: { code: 'SE1' } },
      { type: 'end', raw: { role: 'model', parts: [thought, call] } },
    ]);
  });

  it('defaults missing args to {} and generates unique ids when Gemini gives none', async () => {
    const { client } = stub([
      chunk({ functionCall: { name: 'get_train' } }, { functionCall: { name: 'get_station', args: { q: 'Huế' } } }),
    ]);
    const events = await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req()));
    const calls = events.filter((e) => e.type === 'tool_call');
    expect(calls).toMatchObject([
      { name: 'get_train', args: {} },
      { name: 'get_station', args: { q: 'Huế' } },
    ]);
    const ids = calls.map((c) => (c as { id: string }).id);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(2);
  });

  it('returns raw as plain JSON', async () => {
    const { client } = stub([chunk({ text: 'a', thoughtSignature: 'eA==' })]);
    const events = await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req()));
    const end = events.at(-1) as { raw: unknown };
    expect(structuredClone(end.raw)).toEqual(end.raw);
    expect(Object.getPrototypeOf(end.raw)).toBe(Object.prototype);
  });

  it('fails with BAD_RESPONSE when the stream has no candidates', async () => {
    const { client } = stub([{}, { candidates: [] }]);
    const err = await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req())).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.code).toBe('BAD_RESPONSE');
  });

  it('fails with BAD_RESPONSE on an empty stream', async () => {
    const { client } = stub([]);
    const err = await collect(createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req())).catch((e) => e);
    expect(err.code).toBe('BAD_RESPONSE');
  });
});

describe('error mapping', () => {
  it('maps HTTP 429 to RATE_LIMITED and warns', async () => {
    expect((await failWith(new ApiError({ status: 429, message: 'quota' }))).code).toBe('RATE_LIMITED');
    expect(warnSpy).toHaveBeenCalledWith('Gemini rate limited (429)');
  });

  it('maps HTTP 5xx to UNAVAILABLE', async () => {
    expect((await failWith(new ApiError({ status: 500, message: 'boom' }))).code).toBe('UNAVAILABLE');
    expect((await failWith(new ApiError({ status: 503, message: 'overloaded' }))).code).toBe('UNAVAILABLE');
  });

  it('maps other 4xx (bad key, bad model) to UNAVAILABLE with the status in the message, logged once', async () => {
    const err = await failWith(new ApiError({ status: 403, message: 'API key not valid' }));
    expect(err.code).toBe('UNAVAILABLE');
    expect(err.message).toContain('403');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]?.join(' '))).toContain('403');
  });

  it('maps network failures and timeouts to UNAVAILABLE', async () => {
    expect((await failWith(new TypeError('fetch failed'))).code).toBe('UNAVAILABLE');
    expect((await failWith(new DOMException('timed out', 'TimeoutError'))).code).toBe('UNAVAILABLE');
  });

  it('maps an error thrown mid-stream', async () => {
    const { client } = stub(() =>
      Promise.resolve(
        (async function* () {
          yield chunk({ text: 'a' });
          throw new ApiError({ status: 429, message: 'quota' });
        })(),
      ),
    );
    const events: LlmEvent[] = [];
    const err = await (async () => {
      for await (const e of createGeminiLlm({ apiKey: 'k', model: 'm', client }).stream(req())) events.push(e);
    })().catch((e) => e);
    expect(events).toEqual([{ type: 'text', delta: 'a' }]);
    expect(err.code).toBe('RATE_LIMITED');
  });

  it('maps a malformed stream to BAD_RESPONSE', async () => {
    expect((await failWith(new Error('Incomplete JSON segment at the end'))).code).toBe('BAD_RESPONSE');
  });
});

describe('toGeminiContents', () => {
  it('maps user text and replays a model turn from raw verbatim', () => {
    const raw = { role: 'model', parts: [{ functionCall: { id: 'fc-1', name: 'get_train', args: {} }, thoughtSignature: 'c2ln' }] };
    const contents = toGeminiContents([
      { role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      { role: 'model', parts: [{ type: 'tool_call', id: 'fc-1', name: 'get_train', args: {} }], raw },
      { role: 'user', parts: [{ type: 'tool_result', id: 'fc-1', name: 'get_train', result: { code: 'SE1' } }] },
    ]);
    expect(contents).toEqual([
      { role: 'user', parts: [{ text: 'hi' }] },
      raw,
      { role: 'user', parts: [{ functionResponse: { id: 'fc-1', name: 'get_train', response: { code: 'SE1' } } }] },
    ]);
  });

  it('maps a model turn without raw to text and functionCall parts', () => {
    expect(
      toGeminiContents([
        {
          role: 'model',
          parts: [
            { type: 'text', text: 'Checking' },
            { type: 'tool_call', id: 'call_1', name: 'get_train', args: { code: 'SE1' } },
          ],
        },
      ]),
    ).toEqual([{ role: 'model', parts: [{ text: 'Checking' }, { functionCall: { name: 'get_train', args: { code: 'SE1' } } }] }]);
  });

  it('wraps non-object results and omits ids Gemini did not supply', () => {
    const contents = toGeminiContents([
      { role: 'model', parts: [{ type: 'tool_call', id: 'call_1', name: 'booking_link', args: {} }], raw: { role: 'model', parts: [{ functionCall: { name: 'booking_link', args: {} } }] } },
      {
        role: 'user',
        parts: [
          { type: 'tool_result', id: 'call_1', name: 'booking_link', result: 'https://dsvn.vn' },
          { type: 'tool_result', id: 'call_2', name: 'search_trains', result: [1, 2] },
          { type: 'tool_result', id: 'call_3', name: 'get_station', result: null },
        ],
      },
    ]);
    expect(contents[1]).toEqual({
      role: 'user',
      parts: [
        { functionResponse: { name: 'booking_link', response: { result: 'https://dsvn.vn' } } },
        { functionResponse: { name: 'search_trains', response: { result: [1, 2] } } },
        { functionResponse: { name: 'get_station', response: { result: null } } },
      ],
    });
  });
});

describe('toGeminiTools', () => {
  it('maps declarations to one functionDeclarations tool, and none to []', () => {
    const parameters = { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] };
    expect(toGeminiTools([{ name: 'get_train', description: 'd', parameters }])).toEqual([
      { functionDeclarations: [{ name: 'get_train', description: 'd', parametersJsonSchema: parameters }] },
    ]);
    expect(toGeminiTools([])).toEqual([]);
  });
});

describe('geminiFromEnv', () => {
  it('returns null without a key', () => {
    expect(geminiFromEnv({})).toBeNull();
    expect(geminiFromEnv({ GEMINI_API_KEY: '  ', GEMINI_MODEL: 'm' })).toBeNull();
  });

  it('throws when the key is set but the model is not', () => {
    expect(() => geminiFromEnv({ GEMINI_API_KEY: 'k' })).toThrow(/GEMINI_MODEL/);
    expect(() => geminiFromEnv({ GEMINI_API_KEY: 'k', GEMINI_MODEL: ' ' })).toThrow(/GEMINI_MODEL/);
  });

  it('builds a client when both are set', () => {
    const llm = geminiFromEnv({ GEMINI_API_KEY: 'k', GEMINI_MODEL: 'gemini-x' });
    expect(llm).not.toBeNull();
    expect(typeof llm?.stream).toBe('function');
  });
});
