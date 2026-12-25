import { createDb, migrate, user, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { format } from 'node:util';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createAuth } from '../src/auth/auth';
import { createCodeLimiter, FAIL_CAP } from '../src/auth/code-limit';
import type { SmsSender } from '../src/auth/sms';
import { cookieOf, jsonPost, signUpAndConfirm, sleep, TEST_ENV, testAuth, waitForCode, waitForSms } from './auth-helpers';

let db: Db;
let app: Hono;
let t: ReturnType<typeof testAuth>;

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  t = testAuth(db);
  app = createApp(db, { auth: t.auth });
}, 30_000);
afterEach(() => vi.unstubAllGlobals());

const post = (path: string, body: unknown, a: Hono = app) => jsonPost(a, path, body);
const code = async (r: Response) => ((await r.json()) as { code?: string }).code;
const wrongOf = (c: string) => (c === '000000' ? '111111' : '000000');

describe('a capped request must not reset the code or its attempt counter', () => {
  it('phone: the code from before the cap still verifies', async () => {
    const e164 = '+84971000001';
    for (let i = 1; i <= 3; i++) {
      await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 });
      await waitForSms(t.sms!, e164, i);
    }
    const live = t.sms!.lastCode(e164)!;
    for (let i = 0; i < 2; i++) expect(await (await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 })).json()).toEqual({ message: 'code sent' });
    await sleep(100);
    expect(t.sms!.sent.filter((m) => m.to === e164)).toHaveLength(3);
    expect((await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: live })).status).toBe(200);
  });

  it('phone: wrong guesses are not refunded by capped requests', async () => {
    const e164 = '+84971000002';
    for (let i = 1; i <= 3; i++) {
      await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 });
      await waitForSms(t.sms!, e164, i);
    }
    const live = t.sms!.lastCode(e164)!;
    for (let i = 0; i < 3; i++) await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: wrongOf(live) });
    await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 }); // capped: must not reset the 3 used guesses
    for (let i = 0; i < 2; i++) await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: wrongOf(live) });
    const late = await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: live });
    expect(late.status).toBe(403);
    expect(await code(late)).toBe('TOO_MANY_ATTEMPTS');
  });

  it('email: the reset code from before the cap still works', async () => {
    const email = 'capreset@example.com';
    await signUpAndConfirm(app, t.mailer, email); // 1 of 3
    for (let i = 2; i <= 3; i++) {
      await post('/api/auth/email-otp/request-password-reset', { email });
      await waitForCode(t.mailer, email, i);
    }
    const live = t.mailer.lastCode(email)!;
    const capped = await post('/api/auth/email-otp/request-password-reset', { email });
    expect(await capped.json()).toEqual({ success: true });
    await sleep(100);
    expect(t.mailer.sent.filter((m) => m.to === email)).toHaveLength(3);
    const ok = await post('/api/auth/email-otp/reset-password', { email, otp: live, password: 'a brand new passphrase 77' });
    expect(ok.status).toBe(200);
  });

  it('email: send-verification-otp is capped the same way', async () => {
    const email = 'capsend@example.com';
    await signUpAndConfirm(app, t.mailer, email);
    for (let i = 0; i < 5; i++) await post('/api/auth/email-otp/send-verification-otp', { email, type: 'forget-password' });
    await sleep(200);
    expect(t.mailer.sent.filter((m) => m.to === email)).toHaveLength(3);
  });
});

describe('wrong-code lock', () => {
  it('phone: after 10 wrong codes in a day, verifying is refused even with the right code', async () => {
    const e164 = '+84971000003';
    for (let round = 1; round <= 2; round++) {
      await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 });
      await waitForSms(t.sms!, e164, round);
      for (let i = 0; i < 5; i++) expect((await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: wrongOf(t.sms!.lastCode(e164)!) })).status).toBe(400);
    }
    await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 });
    const right = await waitForSms(t.sms!, e164, 3);
    const locked = await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: right });
    expect(locked.status).toBe(429);
    expect(await code(locked)).toBe('TOO_MANY_FAILED_CODES');
    expect(cookieOf(locked)).toBe('');
    const other = '+84971000004';
    await post('/api/auth/phone-number/send-otp', { phoneNumber: other });
    expect((await post('/api/auth/phone-number/verify', { phoneNumber: other, code: await waitForSms(t.sms!, other) })).status).toBe(200);
  });

  it('email: 10 wrong codes (against issued codes) lock verify-email and reset-password for that address', async () => {
    const email = 'lockme@example.com';
    await signUpAndConfirm(app, t.mailer, email);
    for (let round = 1; round <= 2; round++) {
      await post('/api/auth/email-otp/request-password-reset', { email });
      const otp = await waitForCode(t.mailer, email, round + 1);
      for (let i = 0; i < 5; i++) await post('/api/auth/email-otp/reset-password', { email, otp: wrongOf(otp), password: 'another long passphrase' });
    }
    const locked = await post('/api/auth/email-otp/verify-email', { email, otp: '123456' });
    expect(locked.status).toBe(429);
    expect(await code(locked)).toBe('TOO_MANY_FAILED_CODES');
    expect((await post('/api/auth/email-otp/reset-password', { email, otp: '123456', password: 'another long passphrase' })).status).toBe(429);
  });
});

describe('wrong-code lock: no lockout without a code, only OTP errors count', () => {
  it('10 wrong codes at an address/number that never got a code do not lock it', async () => {
    const email = 'nocode@example.com';
    for (let i = 0; i < FAIL_CAP + 2; i++) await post('/api/auth/email-otp/verify-email', { email, otp: '123456' });
    await post('/api/auth/sign-up/email', { name: 'N', email, password: 'correct horse battery' });
    const right = await waitForCode(t.mailer, email);
    expect((await post('/api/auth/email-otp/verify-email', { email, otp: right })).status).toBe(200);
    const e164 = '+84971000010';
    for (let i = 0; i < FAIL_CAP + 2; i++) await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: '123456' });
    await post('/api/auth/phone-number/send-otp', { phoneNumber: e164 });
    expect((await post('/api/auth/phone-number/verify', { phoneNumber: e164, code: await waitForSms(t.sms!, e164) })).status).toBe(200);
  });

  it('a non-OTP failure on reset-password (short password) is not counted', async () => {
    const email = 'shortpw@example.com';
    await signUpAndConfirm(app, t.mailer, email);
    await post('/api/auth/email-otp/request-password-reset', { email });
    const otp = await waitForCode(t.mailer, email, 2);
    for (let i = 0; i < FAIL_CAP + 2; i++) expect((await post('/api/auth/email-otp/reset-password', { email, otp, password: 'short' })).status).toBe(400);
    expect((await post('/api/auth/email-otp/reset-password', { email, otp, password: 'another long passphrase' })).status).toBe(200);
  });

  it('the deprecated /forget-password/email-otp route is disabled (404)', async () => {
    expect((await post('/api/auth/forget-password/email-otp', { email: 'x@example.com' })).status).toBe(404);
  });
});

describe('code limiter atomicity', () => {
  it('20 concurrent requests for one destination let exactly 3 through', async () => {
    const limiter = createCodeLimiter(db, 'secret');
    const results = await Promise.all(Array.from({ length: 20 }, () => limiter.allow('sms', '+84972000000', 'p')));
    expect(results.filter(Boolean)).toHaveLength(3);
  });
});

function countPwned() {
  const pwned = vi.fn(async () => new Response('00000000000000000000000000000000000:0'));
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (async (input: string | URL | Request, init?: RequestInit) => (String(input).includes('pwnedpasswords') ? pwned() : realFetch(input, init))) as typeof fetch);
  return pwned;
}

describe('the breach check comes after the rate limit and the length rule', () => {
  it('a request over the per-IP limit gets 429 without calling the breach service', async () => {
    const { HIBP_CHECK: _h, AUTH_RATE_LIMIT: _r, ...env } = TEST_ENV;
    const rl = testAuth(db, env);
    const limited = createApp(db, { auth: rl.auth, clientIp: () => '10.9.9.9' });
    const pwned = countPwned();
    const results: number[] = [];
    for (let i = 0; i < 5; i++) results.push((await post('/api/auth/sign-up/email', { name: 'R', email: `rl${i}@example.com`, password: 'correct horse battery' }, limited)).status);
    expect(results).toEqual([200, 200, 200, 429, 429]);
    expect(pwned).toHaveBeenCalledTimes(3);
  });

  it('passwords shorter than 8 are refused on sign-up and reset without calling the breach service', async () => {
    const { HIBP_CHECK: _h, ...env } = TEST_ENV;
    const h = testAuth(db, env);
    const a = createApp(db, { auth: h.auth });
    const pwned = countPwned();
    expect((await post('/api/auth/sign-up/email', { name: 'S', email: 'short@example.com', password: 'abc1234' }, a)).status).toBe(400);
    await signUpAndConfirm(a, h.mailer, 'short2@example.com');
    await post('/api/auth/email-otp/request-password-reset', { email: 'short2@example.com' }, a);
    const otp = await waitForCode(h.mailer, 'short2@example.com', 2);
    const r = await post('/api/auth/email-otp/reset-password', { email: 'short2@example.com', otp, password: 'abc1234' }, a);
    expect(r.status).toBe(400);
    expect(pwned).toHaveBeenCalledTimes(1); // only the good-length sign-up password
  });
});

describe('the console gets no values of a failed query', () => {
  /** What is printed while `run` runs, one text per call. */
  async function printed(run: () => unknown): Promise<string[]> {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await run();
      await sleep(100); // for the background
      return log.mock.calls.map((args) => format(...args));
    } finally {
      log.mockRestore();
    }
  }
  async function without(table: string, run: () => unknown) {
    await db.$client.exec(`alter table "${table}" rename to hidden`);
    try {
      await run();
    } finally {
      await db.$client.exec(`alter table hidden rename to "${table}"`);
    }
  }
  const password = 'correct horse battery';
  it.each([
    ['an email', 'user', '/api/auth/sign-in/email', { email: 'secret@example.com', password }],
    ['an email that holds a word of SQL', 'user', '/api/auth/sign-in/email', { email: 'table.secret@example.com', password }],
    ['a phone number', 'verification', '/api/auth/phone-number/send-otp', { phoneNumber: '+84973000003' }],
    ['a password hash', 'account', '/api/auth/sign-up/email', { name: 'Secret', email: 'secret@example.com', password }],
  ])('when a sign-in route fails: %s', async (_what, table, path, body) => {
    let res!: Response;
    const lines = await printed(() => without(table, async () => { res = await post(path, body); }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'INTERNAL', message: 'Internal error' } });
    expect(lines).toEqual([expect.stringMatching(new RegExp(`^Failed query: .* "${table}"[^]*relation "${table}" does not exist \\(42P01\\)\\n\\s+at `))]);
    expect(lines[0]).not.toMatch(/secret|973000003|argon2|params/i);
  });

  it('and an error with a code is answered by Better Auth, without a line', async () => {
    let res!: Response;
    const lines = await printed(async () => { res = await post('/api/auth/sign-in/email', { email: 'nobody@example.com', password }); });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' });
    expect(lines).toEqual([]);
  });

  const dup = { id: 'dup', name: 'Dup', email: 'dup@example.com', phoneNumber: '+84973000001' };
  const again = async () => void (await db.insert(user).values(dup));
  const appWithSms = (send: SmsSender['send']) => createApp(db, { auth: createAuth(db, { mailer: t.mailer, sms: { send }, env: TEST_ENV }) });
  const sendCode = (send: SmsSender['send']) => printed(() => post('/api/auth/phone-number/send-otp', { phoneNumber: '+84973000002' }, appWithSms(send)));

  it('when a background task fails', async () => {
    await db.insert(user).values(dup);
    const { runInBackground } = await (t.auth as unknown as { $context: Promise<{ runInBackground: (task: Promise<void>) => void }> }).$context;
    const lines = [...(await sendCode(again)), ...(await printed(async () => runInBackground(again())))];
    expect(lines).toEqual([
      expect.stringMatching(/\[Better Auth\]:.* Failed to run background task: Failed query: insert into "user"[^]*duplicate key/),
      expect.stringMatching(/^\[auth\] background task failed: Failed query: insert into "user"[^]*duplicate key/),
    ]);
    expect(lines.join()).not.toMatch(/dup@example\.com|84973000001/);
  });

  it('and other errors are printed as they are', async () => {
    const lines = await sendCode(async () => { throw new Error('gateway down'); });
    expect(lines).toEqual([expect.stringMatching(/\[Better Auth\]:.* Failed to run background task: Error: gateway down\n\s+at /)]);
  });
});

describe('SMS is sent in the background', () => {
  it('a slow SMS provider does not delay the response', async () => {
    const slow: SmsSender = { send: () => new Promise((r) => setTimeout(r, 600)) };
    const slowApp = createApp(db, { auth: createAuth(db, { mailer: t.mailer, sms: slow, env: TEST_ENV }) });
    const t0 = Date.now();
    const r = await post('/api/auth/phone-number/send-otp', { phoneNumber: '+84973000000' }, slowApp);
    expect(r.status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(500);
  });
});
