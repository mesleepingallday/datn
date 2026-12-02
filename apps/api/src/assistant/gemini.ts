import {
  ApiError,
  FinishReason,
  FunctionCallingConfigMode,
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
  type ThinkingConfig,
  type Tool,
} from '@google/genai';
import { LlmError, type LlmClient, type LlmEvent, type LlmMessage, type LlmRequest, type LlmToolDecl } from './llm';

/** The part of a streamed SDK response the adapter reads. */
export type GeminiChunk = Pick<GenerateContentResponse, 'candidates'>;

/** The one SDK call the adapter makes; `ai.models` satisfies it, tests stub it. */
export interface GeminiStreamClient {
  generateContentStream(params: GenerateContentParameters): Promise<AsyncIterable<GeminiChunk>>;
}

export type GeminiLlmOptions = { apiKey: string; model: string; client?: GeminiStreamClient };

/** Per-request timeout. It also bounds reading the streamed body. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Keeps thinking short: thinking tokens count against `maxOutputTokens`.
 * Gemini 3 models take a thinking level, older ones a token budget.
 */
function thinkingConfigFor(model: string): ThinkingConfig {
  return model.startsWith('gemini-3') ? { thinkingLevel: ThinkingLevel.LOW } : { thinkingBudget: 512 };
}

/** `response` must be a JSON object; anything else is wrapped as `{ result }`. */
function toResponseObject(result: unknown): Record<string, unknown> {
  return typeof result === 'object' && result !== null && !Array.isArray(result)
    ? (result as Record<string, unknown>)
    : { result };
}

/** Tool call ids that Gemini itself issued, found in replayed model turns. */
function geminiCallIds(messages: readonly LlmMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const m of messages) {
    const parts = (m.raw as Content | undefined)?.parts;
    if (!Array.isArray(parts)) continue;
    for (const p of parts) if (p.functionCall?.id) ids.add(p.functionCall.id);
  }
  return ids;
}

/**
 * Maps conversation messages to Gemini contents. A model turn with `raw` is
 * sent back verbatim so its thought signatures survive. Ids the adapter made
 * up (Gemini gave none) are not sent to Gemini.
 */
export function toGeminiContents(messages: readonly LlmMessage[]): Content[] {
  const known = geminiCallIds(messages);
  const withId = (id: string) => (known.has(id) ? { id } : {});
  return messages.map((m): Content => {
    if (m.role === 'model' && m.raw !== undefined) return m.raw as Content;
    // No raw: a text-only turn, or history from another source (no thought signatures to keep).
    const parts = m.parts.map((p): Part => {
      switch (p.type) {
        case 'text':
          return { text: p.text };
        case 'tool_call':
          return { functionCall: { ...withId(p.id), name: p.name, args: p.args } };
        case 'tool_result':
          return { functionResponse: { ...withId(p.id), name: p.name, response: toResponseObject(p.result) } };
      }
    });
    return { role: m.role, parts };
  });
}

/** Maps tool declarations to one Gemini tool; no declarations map to `[]`. */
export function toGeminiTools(decls: readonly LlmToolDecl[]): Tool[] {
  if (decls.length === 0) return [];
  return [
    {
      functionDeclarations: decls.map((d) => ({
        name: d.name,
        description: d.description,
        parametersJsonSchema: d.parameters,
      })),
    },
  ];
}

const isNetworkError = (err: unknown): boolean =>
  err instanceof TypeError || (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'));

/** Maps an SDK or transport failure to an `LlmError`; logs the ones an operator must fix. */
function toLlmError(err: unknown): LlmError {
  if (err instanceof LlmError) return err;
  if (err instanceof ApiError) {
    if (err.status === 429) {
      console.warn('Gemini rate limited (429)');
      return new LlmError('RATE_LIMITED', 'Gemini rate limit or quota exceeded', { cause: err });
    }
    if (err.status >= 500) {
      console.error(`Gemini unavailable (HTTP ${err.status}): ${err.message}`);
      return new LlmError('UNAVAILABLE', `Gemini unavailable (HTTP ${err.status})`, { cause: err });
    }
    // 400/403 (bad key), 404 (bad model) and the like: a configuration problem.
    console.error(`Gemini rejected the request (HTTP ${err.status}); check GEMINI_API_KEY and GEMINI_MODEL: ${err.message}`);
    return new LlmError('UNAVAILABLE', `Gemini rejected the request (HTTP ${err.status})`, { cause: err });
  }
  if (isNetworkError(err)) {
    console.error('Gemini unreachable:', err);
    return new LlmError('UNAVAILABLE', 'Gemini unreachable', { cause: err });
  }
  console.error('Gemini returned a malformed response:', err);
  return new LlmError('BAD_RESPONSE', 'Gemini returned a malformed response', { cause: err });
}

/**
 * An `LlmClient` for the Gemini API. Text parts stream as `text` events
 * (thought parts are skipped), function calls as `tool_call`; `end.raw` is the
 * whole model turn, every part of every chunk in order, as plain JSON.
 */
export function createGeminiLlm(options: GeminiLlmOptions): LlmClient {
  const { model } = options;
  const client: GeminiStreamClient =
    options.client ?? new GoogleGenAI({ apiKey: options.apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS } }).models;
  let nextId = 0;

  return {
    async *stream(req: LlmRequest): AsyncGenerator<LlmEvent, void, undefined> {
      const tools = toGeminiTools(req.tools);
      const params: GenerateContentParameters = {
        model,
        contents: toGeminiContents(req.messages),
        config: {
          systemInstruction: req.system,
          maxOutputTokens: req.maxOutputTokens,
          thinkingConfig: thinkingConfigFor(model),
          ...(tools.length > 0 ? { tools } : {}),
          ...(tools.length > 0 && req.toolMode === 'none'
            ? { toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } }
            : {}),
        },
      };

      const parts: Part[] = [];
      let sawCandidate = false;
      let finishReason: FinishReason | undefined;
      try {
        const stream = await client.generateContentStream(params);
        for await (const chunk of stream) {
          const candidate = chunk.candidates?.[0];
          if (!candidate) continue;
          sawCandidate = true;
          if (candidate.finishReason) finishReason = candidate.finishReason;
          for (const part of candidate.content?.parts ?? []) {
            // Plain JSON copy: `raw` is stored and cloned by callers.
            parts.push(JSON.parse(JSON.stringify(part)) as Part);
            if (part.functionCall) {
              const { id, name, args } = part.functionCall;
              if (!name) throw new LlmError('BAD_RESPONSE', 'Gemini function call without a name');
              yield { type: 'tool_call', id: id || `call_${++nextId}`, name, args: args ?? {} };
            } else if (part.text && !part.thought) {
              yield { type: 'text', delta: part.text };
            }
          }
        }
      } catch (err) {
        throw toLlmError(err);
      }
      // No candidates at all: the prompt was blocked or the stream was empty.
      if (!sawCandidate) throw new LlmError('BAD_RESPONSE', 'Gemini returned no candidates');
      // The text so far has streamed already; the answer is just cut short.
      if (finishReason === FinishReason.MAX_TOKENS) console.warn(`Gemini output stopped at MAX_TOKENS (${req.maxOutputTokens})`);
      yield { type: 'end', raw: { role: 'model', parts } satisfies Content };
    },
  };
}

/**
 * The Gemini client configured by `GEMINI_API_KEY` and `GEMINI_MODEL`, or null
 * when no key is set. A key without a model is a configuration error: there is
 * no default model (docs/adr/0002-assistant-llm-provider.md).
 */
export function geminiFromEnv(env: NodeJS.ProcessEnv): LlmClient | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.GEMINI_MODEL?.trim();
  if (!model) {
    throw new Error('GEMINI_API_KEY is set but GEMINI_MODEL is not. Set GEMINI_MODEL to a Gemini model name from Google AI Studio.');
  }
  return createGeminiLlm({ apiKey, model });
}
