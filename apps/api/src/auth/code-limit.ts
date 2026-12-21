import { createHmac, hkdfSync } from 'node:crypto';
import { countAuthFailuresSince, logAuthFailure, purgeAuthCodesBefore, tryLogAuthCode, type Db } from '@vr/db';

/**
 * Caps on codes sent to one destination (email address or phone number).
 *
 * - 3 per 15 minutes: a real person needs one code, or two after a typo or a slow SMS; a third covers
 *   a resend. More than that in a quarter hour is a script, or someone using us to spam the owner of the address.
 * - 10 per day: bounds what one number can cost in SMS fees and how often one inbox can be pestered,
 *   while leaving room for a few separate attempts through the day.
 *
 * Both windows are rolling (the last 15 minutes, the last 24 hours), not calendar days.
 * Both are per destination across purposes, on top of the per-IP rate limits in `auth.ts`.
 */
export const CODE_CAPS = { shortCount: 3, shortWindowMs: 15 * 60_000, dayCount: 10, dayWindowMs: 24 * 60 * 60_000 } as const;

/**
 * Wrong codes per destination in the last 24 hours before verifying is refused for that destination.
 * A code has 5 tries, and a new code (3 per 15 min) restarts them, so without this a guesser could keep
 * cycling; with it, at most 10 guesses a day against 10^6 codes (1 in 100,000 a day).
 */
export const FAIL_CAP = 10;

const PURGE_EVERY_MS = 60 * 60_000;

export type CodeChannel = 'email' | 'sms';

export interface CodeLimiter {
  /** True when a code may be sent now (and the send is recorded atomically); false when a cap is reached. */
  allow(channel: CodeChannel, destination: string, purpose: string, now?: Date): Promise<boolean>;
  /** True when too many wrong codes were tried for this destination in the last 24 hours. */
  isLocked(channel: CodeChannel, destination: string, now?: Date): Promise<boolean>;
  recordFailure(channel: CodeChannel, destination: string, now?: Date): Promise<void>;
}

/** The HMAC key is derived from the auth secret for this one purpose, so the secret itself is never used as a key here. */
export function codeLogKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, '', 'auth-code-log', 32));
}

/** Keyed hash, so the log holds no readable address or number and cannot be rainbow-tabled without the secret. */
export function destinationHash(secret: string, channel: CodeChannel, destination: string): string {
  return createHmac('sha256', codeLogKey(secret)).update(`${channel}:${destination.trim().toLowerCase()}`).digest('hex');
}

export function createCodeLimiter(db: Db, secret: string): CodeLimiter {
  let lastPurge = 0;
  /** Old rows are dropped at most once an hour, not on every send. */
  const maybePurge = async (now: Date) => {
    if (now.getTime() - lastPurge < PURGE_EVERY_MS) return;
    lastPurge = now.getTime();
    await purgeAuthCodesBefore(db, new Date(now.getTime() - 2 * CODE_CAPS.dayWindowMs));
  };
  return {
    async allow(channel, destination, purpose, now = new Date()) {
      const ok = await tryLogAuthCode(
        db,
        { destinationHash: destinationHash(secret, channel, destination), channel, purpose, sentAt: now },
        {
          shortSince: new Date(now.getTime() - CODE_CAPS.shortWindowMs),
          shortMax: CODE_CAPS.shortCount,
          daySince: new Date(now.getTime() - CODE_CAPS.dayWindowMs),
          dayMax: CODE_CAPS.dayCount,
        },
      );
      if (ok) await maybePurge(now);
      return ok;
    },
    async isLocked(channel, destination, now = new Date()) {
      const n = await countAuthFailuresSince(db, destinationHash(secret, channel, destination), new Date(now.getTime() - CODE_CAPS.dayWindowMs));
      return n >= FAIL_CAP;
    },
    async recordFailure(channel, destination, now = new Date()) {
      await logAuthFailure(db, { destinationHash: destinationHash(secret, channel, destination), channel, at: now });
      await maybePurge(now);
    },
  };
}
