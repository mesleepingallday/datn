import { vnToday } from '@vr/core';
import { listStations, type Db } from '@vr/db';
import { LlmError, type LlmClient, type LlmErrorCode, type LlmMessage, type LlmPart } from './llm';
import { systemPrompt, type Lang } from './prompt';
import { runTool, toolDecls } from './tools';

/** One message of the conversation as the chat API carries it. */
export type ChatMessage = { role: 'user' | 'assistant'; text: string };

/** What the agent streams to the chat route. `error` ends the stream without `done`. */
export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; phase: 'start' | 'end' }
  | { type: 'done' }
  | { type: 'error'; code: AgentErrorCode };

export type AgentErrorCode = LlmErrorCode | 'INTERNAL';

export type RunAgentInput = {
  llm: LlmClient;
  db: Db;
  /** The conversation so far, oldest first, ending with the passenger's new message. */
  history: readonly ChatMessage[];
  lang: Lang;
  /** The current time; today's date in Vietnam is derived from it. */
  now: Date;
  /** `now` is the demo clock's: the tools read the scenario only, no real news. */
  demo: boolean;
  /** Whether incidents are published from the news; if not, the tools say that none are tracked. */
  publishesNews: boolean;
  /** Aborting stops the agent quietly: no further LLM calls and no more events. */
  signal?: AbortSignal | undefined;
};

/** Most recent history messages sent to the model: 12 turns; a turn is a passenger message plus its reply, so 24 messages. */
export const MAX_HISTORY_MESSAGES = 24;
/** Longer passenger messages are cut to this many characters. */
export const MAX_USER_MESSAGE_CHARS = 1000;
export const MAX_OUTPUT_TOKENS = 2048;
/** Model turns that may call tools; one more call with tool mode 'none' then forces an answer. */
export const MAX_TOOL_ROUNDS = 4;

/** Applies the history caps and maps chat messages to LLM messages. */
function toLlmMessages(history: readonly ChatMessage[]): LlmMessage[] {
  const recent = history.slice(-MAX_HISTORY_MESSAGES);
  const firstUser = recent.findIndex((m) => m.role === 'user');
  return recent.slice(firstUser === -1 ? recent.length : firstUser).map((m) =>
    m.role === 'user'
      ? { role: 'user', parts: [{ type: 'text', text: m.text.slice(0, MAX_USER_MESSAGE_CHARS) }] }
      : { role: 'model', parts: [{ type: 'text', text: m.text }] },
  );
}

/**
 * Answers the passenger's latest message. Streams the model's text as it
 * arrives, runs the tools the model calls and feeds their results back, for
 * at most `MAX_TOOL_ROUNDS` rounds; then asks once more with tool calls forbidden so the
 * model must answer. Ends with `done`, or with one `error` event.
 */
export async function* runAgent(input: RunAgentInput): AsyncGenerator<AgentEvent, void, undefined> {
  const { llm, db, history, lang, now, demo, publishesNews, signal } = input;
  try {
    if (signal?.aborted) return;
    const today = vnToday(now);
    const stations = (await listStations(db)).map((s) => ({ code: s.code, nameVi: s.nameVi, nameEn: s.nameEn }));
    const system = systemPrompt({ lang, today, stations });
    const messages = toLlmMessages(history);
    const decls = toolDecls();

    for (let round = 0; ; round++) {
      if (signal?.aborted) return;
      const toolsAllowed = round < MAX_TOOL_ROUNDS;
      let text = '';
      const calls: Extract<LlmPart, { type: 'tool_call' }>[] = [];
      let raw: unknown;

      const stream = llm.stream({
        system,
        messages,
        tools: decls,
        ...(toolsAllowed ? {} : { toolMode: 'none' as const }),
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      });
      for await (const e of stream) {
        if (signal?.aborted) return;
        if (e.type === 'text') {
          if (!e.delta) continue;
          text += e.delta;
          yield { type: 'text', delta: e.delta };
        } else if (e.type === 'tool_call') {
          // The final call forbids tool calls; a tool call there anyway is ignored.
          if (toolsAllowed) calls.push({ type: 'tool_call', id: e.id, name: e.name, args: e.args });
        } else {
          raw = e.raw;
        }
      }
      if (signal?.aborted) return;

      if (!text && calls.length === 0) {
        yield { type: 'error', code: 'BAD_RESPONSE' };
        return;
      }
      if (calls.length === 0) {
        yield { type: 'done' };
        return;
      }

      const modelParts: LlmPart[] = text ? [{ type: 'text', text }, ...calls] : [...calls];
      messages.push(raw === undefined ? { role: 'model', parts: modelParts } : { role: 'model', parts: modelParts, raw });

      const results: LlmPart[] = [];
      for (const c of calls) {
        if (signal?.aborted) return;
        yield { type: 'tool', name: c.name, phase: 'start' };
        const result = await runTool(db, c.name, c.args, { today, now, demo, publishesNews });
        yield { type: 'tool', name: c.name, phase: 'end' };
        results.push({ type: 'tool_result', id: c.id, name: c.name, result });
      }
      messages.push({ role: 'user', parts: results });
    }
  } catch (err) {
    if (err instanceof LlmError) {
      yield { type: 'error', code: err.code };
      return;
    }
    console.error('assistant agent failed', err);
    yield { type: 'error', code: 'INTERNAL' };
  }
}
