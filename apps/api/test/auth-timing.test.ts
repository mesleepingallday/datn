import { createDb, migrate, type Db } from '@vr/db';
import type { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { MemoryMailer, type Mail } from '../src/auth/mailer';
import { jsonPost, signUpAndConfirm, testAuth } from './auth-helpers';

class SlowMailer extends MemoryMailer {
  override async send(mail: Mail) {
    await new Promise((r) => setTimeout(r, 400));
    await super.send(mail);
  }
}

let app: Hono;
let db: Db;
const mailer = new SlowMailer();
beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  app = createApp(db, { auth: testAuth(db, undefined, mailer).auth });
  await signUpAndConfirm(app, mailer, 'real@example.com');
}, 30_000);

async function ms(email: string) {
  const t = performance.now();
  const res = await jsonPost(app, '/api/auth/email-otp/request-password-reset', { email });
  expect(res.status).toBe(200);
  return performance.now() - t;
}

describe('forgot password timing', () => {
  it('does not wait for the mail, so known and unknown emails answer equally fast', async () => {
    await ms('warm@example.com');
    const known = await ms('real@example.com');
    const unknown = await ms('ghost@example.com');
    expect(known).toBeLessThan(200);
    expect(unknown).toBeLessThan(200);
  });
});
