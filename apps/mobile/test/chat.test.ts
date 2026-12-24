import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api';
import {
  chatReducer,
  initialChatState,
  splitTrainCodes,
  streamChat,
  toRequest,
  type ChatEvent,
  type ChatState,
} from '../src/lib/chat';

const enc = new TextEncoder();
function sseResponse(chunks: (string | Uint8Array)[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(typeof ch === 'string' ? enc.encode(ch) : ch);
      c.close();
    },
  });
  return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } });
}
const body = { messages: [{ role: 'user' as const, text: 'hi' }], lang: 'vi' as const };

async function collect(it: AsyncIterable<ChatEvent>) {
  const out: ChatEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('streamChat', () => {
  it('yields typed events and posts JSON', async () => {
    let call: { url: string; init: RequestInit } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      call = { url, init };
      return sseResponse([
        'event: tool\ndata: {"name":"search_trains","phase":"start"}\n\n',
        'event: tool\ndata: {"name":"search_trains","phase":"end"}\n\n',
        'event: text\ndata: {"delta":"Xin "}\n\nevent: text\ndata: {"delta":"chào"}\n\n',
        'event: done\ndata: {}\n\n',
      ]);
    }) as unknown as typeof fetch;
    const events = await collect(streamChat('http://x:3000/', body, { fetchImpl }));
    expect(events).toEqual([
      { type: 'tool', name: 'search_trains', phase: 'start' },
      { type: 'tool', name: 'search_trains', phase: 'end' },
      { type: 'text', delta: 'Xin ' },
      { type: 'text', delta: 'chào' },
      { type: 'done' },
    ]);
    expect(call?.url).toBe('http://x:3000/chat');
    expect(call?.init.method).toBe('POST');
    expect(JSON.parse(call?.init.body as string)).toEqual(body);
  });

  it('decodes a UTF-8 character split across chunks', async () => {
    const bytes = enc.encode('event: text\ndata: {"delta":"ạ"}\n\nevent: done\ndata: {}\n\n');
    const cut = bytes.indexOf(0xe1) + 1; // inside the 3-byte "ạ"
    const fetchImpl = (async () => sseResponse([bytes.slice(0, cut), bytes.slice(cut)])) as unknown as typeof fetch;
    expect(await collect(streamChat('http://x', body, { fetchImpl }))).toEqual([
      { type: 'text', delta: 'ạ' },
      { type: 'done' },
    ]);
  });

  it('ignores unknown events and malformed data', async () => {
    const fetchImpl = (async () =>
      sseResponse([
        'event: weird\ndata: {}\n\nevent: text\ndata: {oops\n\nevent: text\ndata: {"delta":"k"}\n\nevent: done\ndata: {}\n\n',
      ])) as unknown as typeof fetch;
    expect(await collect(streamChat('http://x', body, { fetchImpl }))).toEqual([
      { type: 'text', delta: 'k' },
      { type: 'done' },
    ]);
  });

  it('yields the server error code and stops', async () => {
    const fetchImpl = (async () =>
      sseResponse(['event: error\ndata: {"code":"RATE_LIMITED"}\n\n'])) as unknown as typeof fetch;
    expect(await collect(streamChat('http://x', body, { fetchImpl }))).toEqual([{ type: 'error', code: 'RATE_LIMITED' }]);
  });

  it('maps a non-2xx envelope to ApiError', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: { code: 'ASSISTANT_UNAVAILABLE', message: 'off' } }), {
        status: 503,
      })) as unknown as typeof fetch;
    const err = await collect(streamChat('http://x', body, { fetchImpl })).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, code: 'ASSISTANT_UNAVAILABLE' });
  });

  it('non-2xx without envelope is BAD_RESPONSE', async () => {
    const fetchImpl = (async () => new Response('<html>', { status: 502 })) as unknown as typeof fetch;
    const err = await collect(streamChat('http://x', body, { fetchImpl })).catch((e) => e);
    expect(err).toMatchObject({ status: 502, code: 'BAD_RESPONSE' });
  });

  it('fetch throwing is NETWORK', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('fail');
    }) as unknown as typeof fetch;
    const err = await collect(streamChat('http://x', body, { fetchImpl })).catch((e) => e);
    expect(err).toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('2xx without a body is BAD_RESPONSE', async () => {
    const fetchImpl = (async () => ({ ok: true, status: 200, body: null })) as unknown as typeof fetch;
    const err = await collect(streamChat('http://x', body, { fetchImpl })).catch((e) => e);
    expect(err).toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('stream ending without done yields NETWORK error', async () => {
    const fetchImpl = (async () => sseResponse(['event: text\ndata: {"delta":"a"}\n\n'])) as unknown as typeof fetch;
    expect(await collect(streamChat('http://x', body, { fetchImpl }))).toEqual([
      { type: 'text', delta: 'a' },
      { type: 'error', code: 'NETWORK' },
    ]);
  });

  it('abort ends quietly with no error event', async () => {
    const ctrl = new AbortController();
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode('event: text\ndata: {"delta":"a"}\n\n'));
          init.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
        },
      });
      return new Response(stream, { status: 200 });
    }) as unknown as typeof fetch;
    const out: ChatEvent[] = [];
    for await (const e of streamChat('http://x', body, { fetchImpl, signal: ctrl.signal })) {
      out.push(e);
      ctrl.abort();
    }
    expect(out).toEqual([{ type: 'text', delta: 'a' }]);
  });

  it('abort during fetch ends quietly', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const fetchImpl = (async () => {
      throw new DOMException('aborted', 'AbortError');
    }) as unknown as typeof fetch;
    expect(await collect(streamChat('http://x', body, { fetchImpl, signal: ctrl.signal }))).toEqual([]);
  });
});

describe('chatReducer', () => {
  const sent = chatReducer(initialChatState, { type: 'send', text: 'Hi', userId: 'u1', assistantId: 'a1' });

  it('send adds user + streaming assistant and sets pending', () => {
    expect(sent).toEqual({
      pending: true,
      messages: [
        { id: 'u1', role: 'user', text: 'Hi', status: 'done' },
        { id: 'a1', role: 'assistant', text: '', status: 'streaming' },
      ],
    });
  });

  it('text appends and clears tool; tool start/end', () => {
    let s = chatReducer(sent, { type: 'tool', name: 'search_trains', phase: 'start' });
    expect(s.messages[1]?.tool).toBe('search_trains');
    s = chatReducer(s, { type: 'text', delta: 'A' });
    expect(s.messages[1]).toMatchObject({ text: 'A' });
    expect(s.messages[1]).not.toHaveProperty('tool');
    s = chatReducer(s, { type: 'text', delta: 'B' });
    expect(s.messages[1]?.text).toBe('AB');
    s = chatReducer(s, { type: 'tool', name: 'x', phase: 'start' });
    s = chatReducer(s, { type: 'tool', name: 'x', phase: 'end' });
    expect(s.messages[1]?.tool).toBeUndefined();
  });

  it('done marks done and clears pending', () => {
    const s = chatReducer(chatReducer(sent, { type: 'text', delta: 'A' }), { type: 'done' });
    expect(s.pending).toBe(false);
    expect(s.messages[1]).toMatchObject({ status: 'done', text: 'A' });
  });

  it('error marks error with code, keeping partial text', () => {
    const s = chatReducer(chatReducer(sent, { type: 'text', delta: 'A' }), { type: 'error', code: 'UNAVAILABLE' });
    expect(s.pending).toBe(false);
    expect(s.messages[1]).toMatchObject({ status: 'error', errorCode: 'UNAVAILABLE', text: 'A' });
    expect(chatReducer(sent, { type: 'error', code: 'NETWORK' }).messages[1]).toMatchObject({
      status: 'error',
      text: '',
    });
  });

  it('stop marks streaming message done and clears pending', () => {
    const s = chatReducer(chatReducer(sent, { type: 'text', delta: 'A' }), { type: 'stop' });
    expect(s.pending).toBe(false);
    expect(s.messages[1]).toMatchObject({ status: 'done', text: 'A' });
  });

  it('reset clears', () => {
    expect(chatReducer(sent, { type: 'reset' })).toEqual(initialChatState);
  });

  it('a second send closes the streaming row; its text lands in the new row', () => {
    let s = chatReducer(sent, { type: 'text', delta: 'A' });
    s = chatReducer(s, { type: 'tool', name: 'x', phase: 'start' });
    s = chatReducer(s, { type: 'send', text: 'Q2', userId: 'u2', assistantId: 'a2' });
    expect(s.messages[1]).toMatchObject({ id: 'a1', status: 'done', text: 'A' });
    expect(s.messages[1]).not.toHaveProperty('tool');
    s = chatReducer(s, { type: 'text', delta: 'B' });
    expect(s.messages[1]?.text).toBe('A');
    expect(s.messages[3]).toMatchObject({ id: 'a2', text: 'B', status: 'streaming' });
  });

  it('retry removes the failed assistant row and its user message', () => {
    const first = chatReducer(chatReducer(sent, { type: 'done' }), { type: 'send', text: 'Q2', userId: 'u2', assistantId: 'a2' });
    const failed = chatReducer(first, { type: 'error', code: 'NETWORK' });
    const s = chatReducer(failed, { type: 'retry' });
    expect(s.messages.map((m) => m.id)).toEqual(['u1', 'a1']);
    expect(s.pending).toBe(false);
  });

  it('retry is a no-op unless the last message is a failed assistant row', () => {
    expect(chatReducer(sent, { type: 'retry' })).toBe(sent);
    const done = chatReducer(sent, { type: 'done' });
    expect(chatReducer(done, { type: 'retry' })).toBe(done);
    expect(chatReducer(initialChatState, { type: 'retry' })).toBe(initialChatState);
  });

  it('ignores stream actions when nothing is streaming', () => {
    expect(chatReducer(initialChatState, { type: 'text', delta: 'x' })).toBe(initialChatState);
    const done = chatReducer(sent, { type: 'done' });
    expect(chatReducer(done, { type: 'text', delta: 'x' })).toBe(done);
  });
});

describe('toRequest', () => {
  const m = (i: number, role: 'user' | 'assistant', text = `t${i}`, status: 'done' | 'error' = 'done') => ({
    id: String(i),
    role,
    text,
    status,
  });

  it('maps messages and lang', () => {
    const state: ChatState = { pending: false, messages: [m(1, 'user'), m(2, 'assistant')] };
    expect(toRequest(state, 'en')).toEqual({
      messages: [
        { role: 'user', text: 't1' },
        { role: 'assistant', text: 't2' },
      ],
      lang: 'en',
    });
  });

  it('excludes error and empty assistant messages', () => {
    const state: ChatState = {
      pending: true,
      messages: [m(1, 'user'), m(2, 'assistant', 'x', 'error'), m(3, 'user'), { ...m(4, 'assistant', ''), status: 'streaming' }],
    };
    expect(toRequest(state, 'vi').messages.map((x) => x.text)).toEqual(['t1', 't3']);
  });

  it('truncates assistant text to 4000 chars', () => {
    const state: ChatState = {
      pending: false,
      messages: [m(1, 'user'), m(2, 'assistant', 'a'.repeat(5000)), m(3, 'user', 'b'.repeat(10))],
    };
    const out = toRequest(state, 'vi').messages;
    expect(out[1]?.text.length).toBe(4000);
    expect(out[2]?.text).toBe('b'.repeat(10));
  });

  it('keeps the last 24 and starts with a user message', () => {
    const msgs = Array.from({ length: 30 }, (_, i) => m(i, i % 2 === 0 ? 'user' : 'assistant'));
    const out = toRequest({ pending: false, messages: msgs }, 'vi').messages;
    expect(out.length).toBeLessThanOrEqual(24);
    expect(out[0]?.role).toBe('user');
    expect(out.at(-1)?.text).toBe('t29');
  });
});

describe('splitTrainCodes', () => {
  const known = ['SE1', 'SE2', 'TN5'];
  const join = (s: { text: string }[]) => s.map((x) => x.text).join('');

  it('splits known codes with normalization', () => {
    const text = 'Take SE1, or SE 2 or se1 now';
    const segs = splitTrainCodes(text, known);
    expect(segs.filter((s) => s.kind === 'train')).toEqual([
      { kind: 'train', code: 'SE1', text: 'SE1' },
      { kind: 'train', code: 'SE2', text: 'SE 2' },
      { kind: 'train', code: 'SE1', text: 'se1' },
    ]);
    expect(join(segs)).toBe(text);
  });

  it('finds HĐ codes, and tells HĐ2 from HD2', () => {
    const segs = splitTrainCodes('Tàu HĐ1, hđ 2 hoặc HD2', ['HĐ1', 'HĐ2', 'HD2']);
    expect(segs.filter((s) => s.kind === 'train')).toEqual([
      { kind: 'train', code: 'HĐ1', text: 'HĐ1' },
      { kind: 'train', code: 'HĐ2', text: 'hđ 2' },
      { kind: 'train', code: 'HD2', text: 'HD2' },
    ]);
  });

  it('ignores unknown codes and partial words', () => {
    const text = 'SE3 and XSE1 and SE10 and TN5x';
    expect(splitTrainCodes(text, known)).toEqual([{ kind: 'text', text }]);
  });

  it('handles empty input and no codes', () => {
    expect(splitTrainCodes('', known)).toEqual([]);
    expect(splitTrainCodes('hello', [])).toEqual([{ kind: 'text', text: 'hello' }]);
  });

  it('matches at string boundaries', () => {
    expect(splitTrainCodes('SE1', known)).toEqual([{ kind: 'train', code: 'SE1', text: 'SE1' }]);
  });
});
