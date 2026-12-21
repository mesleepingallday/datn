import { createDb, migrate, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { devConsoleSms, httpSmsSender, MemorySms, smsFromEnv } from '../src/auth/sms';
import { cookieOf, jsonPost, signUpAndConfirm, sleep, testAuth, waitForSms } from './auth-helpers';

let db: Db;
let app: Hono;
let sms: MemorySms;
let mailer: ReturnType<typeof testAuth>['mailer'];

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  const t = testAuth(db);
  mailer = t.mailer;
  sms = t.sms!;
  app = createApp(db, { auth: t.auth });
}, 30_000);

const post = (path: string, body: unknown, headers?: Record<string, string>) => jsonPost(app, path, body, headers);
const sendOtp = (phoneNumber: string, headers?: Record<string, string>) => post('/api/auth/phone-number/send-otp', { phoneNumber }, headers);
const verify = (phoneNumber: string, code: string) => post('/api/auth/phone-number/verify', { phoneNumber, code });
const session = async (cookie: string) =>
  (await (await app.request('/api/auth/get-session', { headers: { cookie, origin: 'http://localhost:8081' } })).json()) as { user: { id: string; name: string; phoneNumber: string; phoneNumberVerified: boolean; email: string } } | null;

describe('phone sign-in by SMS code', () => {
  it('signs up on the first verified code, with no password, and signs in again with the same account', async () => {
    const e164 = '+84901234567';
    expect((await sendOtp('0901 234 567')).status).toBe(200); // typed the national way; stored as E.164
    const code = await waitForSms(sms, e164);
    expect(code).toMatch(/^\d{6}$/);
    expect(sms.sent[0]!.text).toContain('Ma xac minh Tra cuu Duong sat');

    const ok = await verify('0901.234.567', code);
    expect(ok.status).toBe(200);
    const cookie = cookieOf(ok);
    expect(cookie).toContain('vr.session_token');
    const first = (await session(cookie))!;
    expect(first.user.phoneNumber).toBe(e164);
    expect(first.user.phoneNumberVerified).toBe(true);
    expect(first.user.name).toBe(e164);
    expect(first.user.email).toBe('84901234567@phone.invalid');

    // the name can be set afterwards
    expect((await post('/api/auth/update-user', { name: 'Lan' }, { cookie })).status).toBe(200);
    expect((await session(cookie))!.user.name).toBe('Lan');

    // sign in again: a fresh code, the same account
    await sendOtp(e164);
    const again = await verify(e164, await waitForSms(sms, e164, 2));
    expect(again.status).toBe(200);
    expect((await session(cookieOf(again)))!.user.id).toBe(first.user.id);
  });

  it('English text with x-lang: en', async () => {
    await sendOtp('0902345678', { 'x-lang': 'en' });
    await waitForSms(sms, '+84902345678');
    expect(sms.sent.find((m) => m.to === '+84902345678')!.text).toContain('verification code');
  });

  it('wrong codes: 5 attempts, then even the right code is refused', async () => {
    const e164 = '+84903456789';
    await sendOtp(e164);
    const code = await waitForSms(sms, e164);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await verify(e164, wrong);
      expect(r.status).toBe(400);
      expect(((await r.json()) as { code: string }).code).toBe('INVALID_OTP');
    }
    const late = await verify(e164, code);
    expect(late.status).toBe(403);
    expect(((await late.json()) as { code: string }).code).toBe('TOO_MANY_ATTEMPTS');
    // the code is gone: no session was created
    expect(cookieOf(late)).toBe('');
  });

  it('an expired code is refused', async () => {
    const e164 = '+84904567890';
    await sendOtp(e164);
    const code = await waitForSms(sms, e164);
    await db.$client.query("update verification set expires_at = now() - interval '1 second' where identifier = $1", [`phone-number-otp-${e164}`]);
    const r = await verify(e164, code);
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code: string }).code).toBe('OTP_EXPIRED');
  });

  it('refuses numbers that are not +84 mobiles, and sends nothing', async () => {
    for (const bad of ['+14155552671', '+441234567890', '0212345678', '12345', 'abc', '']) {
      const r = await sendOtp(bad);
      expect(r.status, bad).toBe(400);
      expect(((await r.json()) as { code: string }).code).toBe('INVALID_PHONE_NUMBER');
    }
    expect((await verify('+14155552671', '123456')).status).toBe(400);
    expect(sms.sent.some((m) => m.to.startsWith('+1') || m.to.startsWith('+44'))).toBe(false);
  });

  it('answers a known and an unknown number alike (no enumeration)', async () => {
    const known = await sendOtp('+84901234567');
    const unknown = await sendOtp('+84909999999');
    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());
    const wrongKnown = await verify('+84901234567', '000001');
    const wrongUnknown = await verify('+84908888888', '000001');
    expect(wrongKnown.status).toBe(wrongUnknown.status);
  });

  it('has no password route for phone accounts and no phone reset', async () => {
    expect((await post('/api/auth/sign-in/phone-number', { phoneNumber: '+84901234567', password: 'x'.repeat(10) })).status).toBe(404);
    expect((await post('/api/auth/phone-number/request-password-reset', { phoneNumber: '+84901234567' })).status).toBe(404);
    expect((await post('/api/auth/phone-number/reset-password', { phoneNumber: '+84901234567', otp: '123456', newPassword: 'x'.repeat(10) })).status).toBe(404);
  });

  it('cannot claim the placeholder email by email sign-up', async () => {
    const r = await post('/api/auth/sign-up/email', { name: 'Mallory', email: '84905555555@phone.invalid', password: 'correct horse battery' });
    expect(r.status).toBe(400);
    expect(mailer.sent.some((m) => m.to.endsWith('@phone.invalid'))).toBe(false);
  });

  it('never mails a phone account', async () => {
    expect(mailer.sent.some((m) => m.to.endsWith('@phone.invalid'))).toBe(false);
  });
});

describe('without an SMS sender', () => {
  it('answers 503 SMS_UNAVAILABLE, not a fake 200', async () => {
    const t = testAuth(db, undefined, undefined, null);
    const bare = createApp(db, { auth: t.auth });
    for (const path of ['/api/auth/phone-number/send-otp', '/api/auth/phone-number/verify']) {
      const r = await jsonPost(bare, path, { phoneNumber: '+84901234567', code: '123456' });
      expect(r.status).toBe(503);
      expect(((await r.json()) as { code: string }).code).toBe('SMS_UNAVAILABLE');
    }
    // email accounts are unaffected
    await signUpAndConfirm(bare, t.mailer, 'nosms@example.com');
  });
});

describe('SMS senders', () => {
  it('smsFromEnv: HTTP when configured, console only on a local dev machine, else null', () => {
    expect(smsFromEnv({ NODE_ENV: 'development' })).not.toBeNull();
    expect(smsFromEnv({ NODE_ENV: 'production' })).toBeNull();
    expect(smsFromEnv({})).toBeNull();
    expect(smsFromEnv({ NODE_ENV: 'development', BETTER_AUTH_URL: 'https://api.example.com' })).toBeNull();
    expect(smsFromEnv({ NODE_ENV: 'production', SMS_ENDPOINT: 'https://sms.example.com/send', SMS_TOKEN: 't' })).not.toBeNull();
  });

  it('the console sender prints DEV ONLY', async () => {
    const lines: string[] = [];
    await devConsoleSms((l) => lines.push(l)).send('+84901234567', 'code 123456');
    expect(lines.join()).toContain('DEV ONLY');
  });

  it('the HTTP sender POSTs {to, text} with a Bearer token, and fails on a non-2xx answer', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = httpSmsSender({ endpoint: 'https://sms.example.com/send', token: 'tok' }, (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200 });
    }) as typeof fetch);
    await ok.send('+84901234567', 'hello');
    expect(calls[0]!.url).toBe('https://sms.example.com/send');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ to: '+84901234567', text: 'hello' });
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    const bad = httpSmsSender({ endpoint: 'https://sms.example.com/send', token: 'tok' }, (async () => new Response('code 123456', { status: 500 })) as typeof fetch);
    await expect(bad.send('+84901234567', 'hello')).rejects.toThrow('500');
    await sleep(0);
  });
});
