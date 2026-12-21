import { isLocalDev, type Env } from './env';

export interface SmsSender {
  send(toE164: string, text: string): Promise<void>;
}

/** Thrown by `httpSmsSender` when the provider does not answer 2xx. The body is never included (it may echo the code). */
export class SmsSendError extends Error {
  constructor(readonly status: number) {
    super(`SMS provider answered ${status}`);
  }
}

/**
 * POSTs `{ to, text }` as JSON with `Authorization: Bearer <token>`.
 * The owner adapts this body to whichever SMS provider they pick (see README).
 */
export function httpSmsSender({ endpoint, token }: { endpoint: string; token: string }, fetchImpl: typeof fetch = fetch): SmsSender {
  return {
    async send(to, text) {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ to, text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new SmsSendError(res.status);
    },
  };
}

/** Development only: prints the SMS, code included, to the console. */
export function devConsoleSms(log: (line: string) => void = console.log): SmsSender {
  return {
    async send(to, text) {
      log(`[sms DEV ONLY] to=${to}\n${text}\n(DEV ONLY: never shipped outside NODE_ENV=development)`);
    },
  };
}

/** Collects SMS in memory, for tests. */
export class MemorySms implements SmsSender {
  readonly sent: { to: string; text: string }[] = [];
  async send(to: string, text: string): Promise<void> {
    this.sent.push({ to, text });
  }
  /** The latest 6-digit code sent to `to`, or null. */
  lastCode(to: string): string | null {
    const sms = [...this.sent].reverse().find((m) => m.to === to);
    return sms?.text.match(/\b\d{6}\b/)?.[0] ?? null;
  }
}

/** HTTP when SMS_ENDPOINT is set, else the console on a local dev machine, else null (phone sign-in stays disabled). */
export function smsFromEnv(env: Env): SmsSender | null {
  if (env.SMS_ENDPOINT) return httpSmsSender({ endpoint: env.SMS_ENDPOINT, token: env.SMS_TOKEN ?? '' });
  if (isLocalDev(env)) return devConsoleSms();
  return null;
}
