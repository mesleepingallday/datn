import type { Db } from '@vr/db';
import type { Hono } from 'hono';
import { createAuth } from '../src/auth/auth';
import { MemoryMailer, type Mailer } from '../src/auth/mailer';
import { MemorySms } from '../src/auth/sms';

export const ORIGIN = 'http://localhost:8081';
export const TEST_ENV = { NODE_ENV: 'test', BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-123456', AUTH_RATE_LIMIT: 'off', HIBP_CHECK: 'off' };

export function testAuth(db: Db, env: Record<string, string | undefined> = TEST_ENV, mailer: Mailer = new MemoryMailer(), sms: MemorySms | null = new MemorySms()) {
  return { mailer: mailer as MemoryMailer, sms, auth: createAuth(db, { mailer, ...(sms ? { sms } : {}), env }) };
}

/** SMS is sent after the response, so wait (briefly) for the code to arrive. */
export async function waitForSms(sms: MemorySms, to: string, count = 1): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const code = sms.lastCode(to);
    if (code && sms.sent.filter((m) => m.to === to).length >= count) return code;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`no SMS sent to ${to}`);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const jsonPost = (app: Hono, path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });

/** The `name=value` pairs of a response's Set-Cookie headers, joined as a Cookie header. */
export function cookieOf(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .filter((c) => !c.endsWith('='))
    .join('; ');
}

/** Signs up, confirms the emailed code, and returns the session Cookie header. */
export async function signUpAndConfirm(app: Hono, mailer: InstanceType<typeof import('../src/auth/mailer').MemoryMailer>, email: string, password = 'correct horse battery', name = 'Test User'): Promise<string> {
  const up = await jsonPost(app, '/api/auth/sign-up/email', { name, email, password });
  if (up.status !== 200) throw new Error(`sign-up failed: ${up.status} ${await up.text()}`);
  const code = await waitForCode(mailer, email);
  const ok = await jsonPost(app, '/api/auth/email-otp/verify-email', { email, otp: code });
  if (ok.status !== 200) throw new Error(`verify failed: ${ok.status} ${await ok.text()}`);
  return cookieOf(ok);
}

/** Mail is sent after the response, so wait (briefly) for the code to arrive. */
export async function waitForCode(mailer: MemoryMailer, email: string, count = 1): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const n = mailer.sent.filter((m) => m.to === email).length;
    const code = mailer.lastCode(email);
    if (code && n >= count) return code;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`no code sent to ${email}`);
}
