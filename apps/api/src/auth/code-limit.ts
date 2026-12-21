import { createHmac } from 'node:crypto';
import { countAuthCodesSince, logAuthCode, type Db } from '@vr/db';

/**
 * Caps on codes sent to one destination (email address or phone number).
 *
 * - 3 per 15 minutes: a real person needs one code, or two after a typo or a slow SMS; a third covers
 *   a resend. More than that in a quarter hour is a script, or someone using us to spam the owner of the address.
 * - 10 per day: bounds what one number can cost in SMS fees and how often one inbox can be pestered,
 *   while leaving room for a few separate attempts through the day.
 *
 * Both are per destination across purposes, on top of the per-IP rate limits in `auth.ts`.
 */
export const CODE_CAPS = { shortCount: 3, shortWindowMs: 15 * 60_000, dayCount: 10, dayWindowMs: 24 * 60 * 60_000 } as const;

export type CodeChannel = 'email' | 'sms';

export interface CodeLimiter {
  /** True when a code may be sent now (and the send is recorded); false when a cap is reached (nothing recorded). */
  allow(channel: CodeChannel, destination: string, purpose: string, now?: Date): Promise<boolean>;
}

/** Keyed hash, so the log holds no readable address or number and cannot be rainbow-tabled without the secret. */
export function destinationHash(secret: string, channel: CodeChannel, destination: string): string {
  return createHmac('sha256', secret).update(`${channel}:${destination.trim().toLowerCase()}`).digest('hex');
}

export function createCodeLimiter(db: Db, secret: string): CodeLimiter {
  return {
    async allow(channel, destination, purpose, now = new Date()) {
      const h = destinationHash(secret, channel, destination);
      const [short, day] = await Promise.all([
        countAuthCodesSince(db, h, new Date(now.getTime() - CODE_CAPS.shortWindowMs)),
        countAuthCodesSince(db, h, new Date(now.getTime() - CODE_CAPS.dayWindowMs)),
      ]);
      if (short >= CODE_CAPS.shortCount || day >= CODE_CAPS.dayCount) return false;
      await logAuthCode(db, { destinationHash: h, channel, purpose, sentAt: now }, new Date(now.getTime() - 2 * CODE_CAPS.dayWindowMs));
      return true;
    },
  };
}
