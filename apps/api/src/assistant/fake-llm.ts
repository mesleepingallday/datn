import { LlmError, type LlmClient, type LlmEvent, type LlmRequest } from './llm';

/** One scripted model turn: events to emit, or an `LlmError` to throw. */
export type ScriptedStep = LlmEvent[] | LlmError;

/**
 * A scripted `LlmClient` for tests and offline demo replay. Each `stream` call
 * plays the next step; an `end` event is appended when the step has none.
 * Every request is recorded (as a snapshot) in `requests`.
 */
export class ScriptedLlm implements LlmClient {
  readonly requests: LlmRequest[] = [];
  private readonly steps: ScriptedStep[];

  constructor(steps: ScriptedStep[]) {
    this.steps = [...steps];
  }

  stream(req: LlmRequest): AsyncIterable<LlmEvent> {
    this.requests.push(structuredClone(req));
    const call = this.requests.length;
    const step = this.steps[call - 1];
    const total = this.steps.length;
    return (async function* () {
      if (step === undefined) throw new Error(`ScriptedLlm: no step left for call ${call} (${total} scripted)`);
      if (step instanceof LlmError) throw step;
      yield* step;
      if (!step.some((e) => e.type === 'end')) yield { type: 'end' } satisfies LlmEvent;
    })();
  }
}
