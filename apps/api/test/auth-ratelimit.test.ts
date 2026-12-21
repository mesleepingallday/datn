import { createDb, migrate, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { jsonPost, TEST_ENV, testAuth } from './auth-helpers';

let db: Db;
let app: Hono;
beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  const { auth } = testAuth(db, { ...TEST_ENV, AUTH_RATE_LIMIT: undefined });
  app = createApp(db, { auth, clientIp: (c) => c.req.header('x-test-ip') });
}, 30_000);

const login = (ip: string, extra: Record<string, string> = {}) =>
  jsonPost(app, '/api/auth/sign-in/email', { email: 'x@example.com', password: 'whatever12' }, { 'x-test-ip': ip, ...extra });

describe('rate limiting keys on the socket address', () => {
  it('gives each address its own bucket and ignores spoofed X-Forwarded-For / client IP headers', async () => {
    for (let i = 0; i < 5; i++) expect((await login('10.0.0.1')).status).toBe(401);
    expect((await login('10.0.0.1')).status).toBe(429);
    expect((await login('10.0.0.1', { 'x-forwarded-for': '9.9.9.9', 'x-vr-client-ip': '8.8.8.8' })).status).toBe(429);
    expect((await login('10.0.0.2')).status).toBe(401);
  });
});
