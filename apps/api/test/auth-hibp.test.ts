import { createHash } from 'node:crypto';
import { createDb, migrate, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { cookieOf, jsonPost, testAuth, TEST_ENV, waitForCode } from './auth-helpers';

// Breach check ON (HIBP_CHECK unset); the network is mocked.
const { HIBP_CHECK: _off, ...ENV } = TEST_ENV;
const realFetch = globalThis.fetch;

const BREACHED = 'password12345';
const FINE = 'a-rather-unusual-passphrase-4821';
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').toUpperCase();

/** Answers Pwned Passwords range queries as the real API does: SUFFIX:COUNT lines (with padding). */
function mockPwned(opts: { fail?: 'network' | 'status' | 'hang' } = {}) {
  const requested: string[] = [];
  vi.stubGlobal('fetch', (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://api.pwnedpasswords.com/range/')) return realFetch(input, init);
    requested.push(url.slice(-5));
    if (opts.fail === 'network') throw new TypeError('fetch failed');
    if (opts.fail === 'status') return new Response('nope', { status: 503 });
    const h = sha1(BREACHED);
    const body = url.endsWith(h.slice(0, 5)) ? `${h.slice(5)}:12345\r\n0000000000000000000000000000000000A:0` : '00000000000000000000000000000000000:0';
    return new Response(body);
  }) as typeof fetch);
  return requested;
}

let db: Db;
let app: Hono;
let mailer: ReturnType<typeof testAuth>['mailer'];

beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  const t = testAuth(db, ENV);
  mailer = t.mailer;
  app = createApp(db, { auth: t.auth });
}, 30_000);
afterEach(() => vi.unstubAllGlobals());

const signUp = (email: string, password: string) => jsonPost(app, '/api/auth/sign-up/email', { name: 'T', email, password });

describe('breached passwords (Have I Been Pwned)', () => {
  it('refuses a breached password at sign-up and sends only a 5-character hash prefix', async () => {
    const requested = mockPwned();
    const res = await signUp('breach1@example.com', BREACHED);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('PASSWORD_COMPROMISED');
    expect(requested).toEqual([sha1(BREACHED).slice(0, 5)]);
    expect(mailer.sent.some((m) => m.to === 'breach1@example.com')).toBe(false);
  });

  it('accepts a password that is not in the corpus', async () => {
    mockPwned();
    expect((await signUp('fine1@example.com', FINE)).status).toBe(200);
  });

  it('refuses a breached new password on reset too', async () => {
    mockPwned();
    const email = 'reset1@example.com';
    expect((await signUp(email, FINE)).status).toBe(200);
    await jsonPost(app, '/api/auth/email-otp/verify-email', { email, otp: await waitForCode(mailer, email) });
    await jsonPost(app, '/api/auth/email-otp/request-password-reset', { email });
    const otp = await waitForCode(mailer, email, 2);
    const bad = await jsonPost(app, '/api/auth/email-otp/reset-password', { email, otp, password: BREACHED });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { code: string }).code).toBe('PASSWORD_COMPROMISED');
    // the code was not spent by the refused attempt
    const ok = await jsonPost(app, '/api/auth/email-otp/reset-password', { email, otp, password: FINE + 'x' });
    expect(ok.status).toBe(200);
  });

  it.each(['network', 'status'] as const)('fails open when the service is down (%s) and logs it', async (fail) => {
    mockPwned({ fail });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await signUp(`open-${fail}@example.com`, BREACHED);
    expect(res.status).toBe(200);
    expect(cookieOf(res)).toBe(''); // still needs the email code
    expect(log.mock.calls.flat().join(' ')).toContain('breached-password check unavailable');
    log.mockRestore();
  });
});
