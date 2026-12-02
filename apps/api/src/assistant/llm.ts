/**
 * Provider-neutral LLM port for the assistant (docs/adr/0002-assistant-llm-provider.md).
 * Adapters (Gemini, a scripted fake, ...) implement `LlmClient`; nothing here
 * depends on a vendor SDK.
 */

/** A JSON Schema object, kept to the plain subset providers accept. */
export type JsonSchema = Record<string, unknown>;

/** A tool as the model sees it: name, description and parameter schema. */
export type LlmToolDecl = { name: string; description: string; parameters: JsonSchema };

export type LlmPart =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_result'; id: string; name: string; result: unknown };

/**
 * One conversation turn. `raw` is the provider's own content for a model turn,
 * kept verbatim (e.g. Gemini thought signatures) and sent back unchanged by the
 * adapter that produced it; other adapters ignore it.
 */
export type LlmMessage = { role: 'user' | 'model'; parts: LlmPart[]; raw?: unknown };

export type LlmRequest = {
  system: string;
  messages: LlmMessage[];
  tools: LlmToolDecl[];
  /**
   * 'auto' (the default): the model may call tools. 'none': the model must
   * answer in text; tools stay declared because the history may hold tool calls.
   */
  toolMode?: 'auto' | 'none';
  maxOutputTokens: number;
};

/**
 * Streamed model output. A stream ends with exactly one `end`, whose `raw` is
 * the provider content of the whole model turn (for `LlmMessage.raw`).
 */
export type LlmEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'end'; raw?: unknown };

export interface LlmClient {
  stream(req: LlmRequest): AsyncIterable<LlmEvent>;
}

export type LlmErrorCode = 'RATE_LIMITED' | 'UNAVAILABLE' | 'BAD_RESPONSE';

/** An expected provider failure, mapped to a code the agent loop can act on. */
export class LlmError extends Error {
  readonly code: LlmErrorCode;

  constructor(code: LlmErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'LlmError';
    this.code = code;
  }
}
