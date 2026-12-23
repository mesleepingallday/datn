import { normalizeTrainCode } from '@vr/core';
import { ApiError, errorEnvelope } from './api';
import { createSseParser } from './sse';

export type ChatLang = 'vi' | 'en';
export type ChatRequest = { messages: { role: 'user' | 'assistant'; text: string }[]; lang: ChatLang };

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; phase: 'start' | 'end' }
  | { type: 'done' }
  | { type: 'error'; code: string };

function toEvent(name: string, raw: string): ChatEvent | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  switch (name) {
    case 'text':
      return typeof o.delta === 'string' ? { type: 'text', delta: o.delta } : null;
    case 'tool':
      return typeof o.name === 'string' && (o.phase === 'start' || o.phase === 'end')
        ? { type: 'tool', name: o.name, phase: o.phase }
        : null;
    case 'done':
      return { type: 'done' };
    case 'error':
      return { type: 'error', code: typeof o.code === 'string' ? o.code : 'INTERNAL' };
    default:
      return null;
  }
}

/**
 * POST {baseUrl}/chat and yield events as they stream in. Throws ApiError for
 * failures before the stream starts; later failures arrive as an 'error' event.
 * Aborting via `signal` ends the iteration quietly.
 */
export async function* streamChat(
  baseUrl: string,
  body: ChatRequest,
  opts: { fetchImpl: typeof fetch; signal?: AbortSignal },
): AsyncGenerator<ChatEvent> {
  const { fetchImpl, signal } = opts;
  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    if (signal?.aborted) return;
    throw new ApiError(0, 'NETWORK', 'Network request failed');
  }

  if (res.status < 200 || res.status >= 300) {
    let envelope: ReturnType<typeof errorEnvelope> = null;
    try {
      envelope = errorEnvelope(JSON.parse(await res.text()));
    } catch {
      // not JSON
    }
    if (!envelope) throw new ApiError(res.status, 'BAD_RESPONSE', `Unexpected response (HTTP ${res.status})`);
    throw new ApiError(res.status, envelope.code, envelope.message, envelope.candidates);
  }
  if (!res.body) throw new ApiError(res.status, 'BAD_RESPONSE', 'Response had no body');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  let finished = false;
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        if (signal?.aborted) return;
        break; // connection dropped
      }
      if (chunk.done) break;
      for (const m of parser.feed(decoder.decode(chunk.value, { stream: true }))) {
        const ev = toEvent(m.event, m.data);
        if (!ev) continue;
        yield ev;
        if (ev.type === 'done' || ev.type === 'error') {
          finished = true;
          return;
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  if (!finished && !signal?.aborted) yield { type: 'error', code: 'NETWORK' };
}

export type ChatUiMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  status: 'streaming' | 'done' | 'error';
  tool?: string;
  errorCode?: string;
};
export type ChatState = { messages: ChatUiMessage[]; pending: boolean };
export const initialChatState: ChatState = { messages: [], pending: false };

export type ChatAction =
  | { type: 'send'; text: string; userId: string; assistantId: string }
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; phase: 'start' | 'end' }
  | { type: 'done' }
  | { type: 'error'; code: string }
  | { type: 'stop' }
  | { type: 'retry' }
  | { type: 'reset' };

/** Applies `fn` to the streaming assistant message; no-op when none is streaming. */
function patchStreaming(
  state: ChatState,
  fn: (m: ChatUiMessage) => ChatUiMessage,
  pending = state.pending,
): ChatState {
  const i = state.messages.findIndex((m) => m.role === 'assistant' && m.status === 'streaming');
  if (i === -1) return state;
  const messages = state.messages.slice();
  messages[i] = fn(messages[i] as ChatUiMessage);
  return { messages, pending };
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'send':
      return {
        pending: true,
        messages: [
          // A new turn closes any row still streaming, so late events never land in it.
          ...state.messages.map(({ tool: _t, ...m }) =>
            m.role === 'assistant' && m.status === 'streaming' ? { ...m, status: 'done' as const } : m,
          ),
          { id: action.userId, role: 'user', text: action.text, status: 'done' },
          { id: action.assistantId, role: 'assistant', text: '', status: 'streaming' },
        ],
      };
    case 'text':
      return patchStreaming(state, ({ tool: _t, ...m }) => ({ ...m, text: m.text + action.delta }));
    case 'tool':
      return patchStreaming(state, ({ tool: _t, ...m }) =>
        action.phase === 'start' ? { ...m, tool: action.name } : m,
      );
    case 'done':
      return patchStreaming(state, ({ tool: _t, ...m }) => ({ ...m, status: 'done' }), false);
    case 'stop':
      return patchStreaming(state, ({ tool: _t, ...m }) => ({ ...m, status: 'done' }), false);
    case 'error':
      return patchStreaming(
        state,
        ({ tool: _t, ...m }) => ({ ...m, status: 'error', errorCode: action.code }),
        false,
      );
    case 'retry': {
      // Drop the trailing failed assistant row and the user message that triggered it.
      const last = state.messages.at(-1);
      if (state.pending || !last || last.role !== 'assistant' || last.status !== 'error') return state;
      const rest = state.messages.slice(0, -1);
      if (rest.at(-1)?.role === 'user') rest.pop();
      return { ...state, messages: rest };
    }
    case 'reset':
      return initialChatState;
  }
}

const MAX_MESSAGES = 24;

/** Request body: the last 12 turns, minus failed/empty assistant messages, starting with a user message. */
/** The server truncates assistant history to this; slicing here saves the bytes. */
const MAX_ASSISTANT_CHARS = 4000;

export function toRequest(state: ChatState, lang: ChatLang): ChatRequest {
  const sendable = state.messages
    .filter((m) => m.status !== 'error' && !(m.role === 'assistant' && m.text === ''))
    .map((m) => ({ role: m.role, text: m.role === 'assistant' ? m.text.slice(0, MAX_ASSISTANT_CHARS) : m.text }));
  const messages = sendable.slice(-MAX_MESSAGES);
  while (messages.length > 0 && messages[0]?.role !== 'user') messages.shift();
  return { messages, lang };
}

export type TrainSegment = { kind: 'text'; text: string } | { kind: 'train'; code: string; text: string };

/** Splits text around known train codes ("SE1", "SE 1", "se1", "HĐ1"); segment texts concatenate to the input. */
export function splitTrainCodes(text: string, knownCodes: readonly string[]): TrainSegment[] {
  const known = new Set(knownCodes.map(normalizeTrainCode));
  const out: TrainSegment[] = [];
  const word = /[A-Za-zĐđ0-9]/;
  const re = /([A-Za-zĐđ]{1,3}) ?(\d{1,4})/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index;
    const end = start + m[0].length;
    const code = normalizeTrainCode(`${m[1]}${m[2]}`);
    if (!known.has(code)) continue;
    if ((start > 0 && word.test(text[start - 1] as string)) || (end < text.length && word.test(text[end] as string))) {
      continue;
    }
    if (start > last) out.push({ kind: 'text', text: text.slice(last, start) });
    out.push({ kind: 'train', code, text: m[0] });
    last = end;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}
