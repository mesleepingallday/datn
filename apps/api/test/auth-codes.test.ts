import { createDb, migrate, type Db } from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { CODE_CAPS, createCodeLimiter, destinationHash } from '../src/auth/code-limit';
import { jsonPost, signUpAndConfirm, sleep, testAuth, waitForSms } from './auth-helpers';

let db: Db;

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
}, 30_000);

const MIN = 60_000;

describe('code limiter', () => {
  it('allows 3 per 15 minutes and 10 per day per destination, and records only allowed sends', async () => {
    const limiter = createCodeLimiter(db, 'secret');
    const t0 = new Date('2026-12-20T00:00:00Z');
    const at = (min: number) => new Date(t0.getTime() + min * MIN);
    const dest = '+84911111111';
    expect(CODE_CAPS.shortCount).toBe(3);
    // 3 in the first window, the 4th is refused
    expect(await limiter.allow('sms', dest, 'p', at(0))).toBe(true);
    expect(await limiter.allow('sms', dest, 'p', at(1))).toBe(true);
    expect(await limiter.allow('sms', dest, 'p', at(2))).toBe(true);
    expect(await limiter.allow('sms', dest, 'p', at(3))).toBe(false);
    expect(await limiter.allow('sms', dest, 'p', at(14))).toBe(false);
    // a refused attempt is not recorded: the window ends 15 min after the allowed ones
    expect(await limiter.allow('sms', dest, 'p', at(16))).toBe(true); // 2 min send is now > 15 min old... only at(2) remains inside (16-15=1)
    // another destination is independent
    expect(await limiter.allow('sms', '+84922222222', 'p', at(3))).toBe(true);
    // same text on another channel is a different destination
    expect(await limiter.allow('email', dest, 'p', at(3))).toBe(true);
  });

  it('stops at 10 a day even when the short window is clear', async () => {
    const limiter = createCodeLimiter(db, 'secret');
    const t0 = new Date('2026-12-20T00:00:00Z');
    const dest = 'daily@example.com';
    let allowed = 0;
    for (let i = 0; i < 14; i++) {
      // 2 sends every 20 minutes: never more than 3 in 15 minutes
      const when = new Date(t0.getTime() + Math.floor(i / 2) * 20 * MIN + (i % 2));
      if (await limiter.allow('email', dest, 'p', when)) allowed++;
    }
    expect(allowed).toBe(CODE_CAPS.dayCount);
    // a day later it is open again
    expect(await limiter.allow('email', dest, 'p', new Date(t0.getTime() + 25 * 60 * MIN))).toBe(true);
  });

  it('stores a keyed hash, not the address or number', async () => {
    const h = destinationHash('secret', 'sms', '+84933333333');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain('933333333');
    expect(destinationHash('other', 'sms', '+84933333333')).not.toBe(h);
    expect(destinationHash('secret', 'email', 'A@B.com')).toBe(destinationHash('secret', 'email', ' a@b.com '));
    const rows = await db.$client.query<{ destination_hash: string }>('select destination_hash from auth_code_log');
    expect(rows.rows.every((r) => /^[0-9a-f]{64}$/.test(r.destination_hash))).toBe(true);
  });
});

describe('caps through the HTTP API', () => {
  it('phone: the 4th request in 15 minutes looks like a success but sends nothing', async () => {
    const t = testAuth(db);
    const app = createApp(db, { auth: t.auth });
    const e164 = '+84944444444';
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await jsonPost(app, '/api/auth/phone-number/send-otp', { phoneNumber: e164 });
      statuses.push(r.status);
      expect(await r.json()).toEqual({ message: 'code sent' });
      await waitForSms(t.sms!, e164, Math.min(i + 1, 3));
    }
    await sleep(200);
    expect(statuses).toEqual([200, 200, 200, 200, 200]);
    expect(t.sms!.sent.filter((m) => m.to === e164)).toHaveLength(3);
  });

  it('email: codes stop at the cap; the answer is the same', async () => {
    const t = testAuth(db);
    const app = createApp(db, { auth: t.auth });
    const email = 'capped@example.com';
    await signUpAndConfirm(app, t.mailer, email); // 1 code sent
    const bodies: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await jsonPost(app, '/api/auth/email-otp/request-password-reset', { email });
      expect(r.status).toBe(200);
      bodies.push(await r.json());
      await sleep(60);
    }
    await sleep(200);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    expect(t.mailer.sent.filter((m) => m.to === email)).toHaveLength(3); // 1 sign-up + 2 resets
  });
});
