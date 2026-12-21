import { createDb, migrate } from '@vr/db';
import { describe, expect, it } from 'vitest';
import { AuthConfigError, createAuth } from '../src/auth/auth';
import { isLocalDev, parseWebOrigins } from '../src/auth/env';
import { devConsoleMailer, mailerFromEnv, MemoryMailer } from '../src/auth/mailer';

describe('dev-only conveniences', () => {
  it('isLocalDev needs NODE_ENV=development and a loopback or unset BETTER_AUTH_URL', () => {
    expect(isLocalDev({ NODE_ENV: 'development' })).toBe(true);
    expect(isLocalDev({ NODE_ENV: 'development', BETTER_AUTH_URL: 'http://localhost:3000' })).toBe(true);
    expect(isLocalDev({ NODE_ENV: 'development', BETTER_AUTH_URL: 'http://127.0.0.1:3000' })).toBe(true);
    expect(isLocalDev({ NODE_ENV: 'development', BETTER_AUTH_URL: 'https://api.example.com' })).toBe(false);
    expect(isLocalDev({ NODE_ENV: 'production' })).toBe(false);
    expect(isLocalDev({})).toBe(false);
  });

  it('mailerFromEnv: SMTP, else console only on a local dev machine, else null', () => {
    expect(mailerFromEnv({ NODE_ENV: 'development' })).not.toBeNull();
    expect(mailerFromEnv({ NODE_ENV: 'production' })).toBeNull();
    expect(mailerFromEnv({})).toBeNull();
    expect(mailerFromEnv({ NODE_ENV: 'development', BETTER_AUTH_URL: 'https://api.example.com' })).toBeNull();
    expect(mailerFromEnv({ NODE_ENV: 'production', GMAIL_USER: 'a@gmail.com', GMAIL_APP_PASSWORD: 'x' })).not.toBeNull();
  });

  it('createAuth refuses a missing secret unless on a local dev machine', async () => {
    const db = await createDb('pglite:memory');
    await migrate(db);
    const deps = { mailer: new MemoryMailer() };
    expect(() => createAuth(db, { ...deps, env: { NODE_ENV: 'production' } })).toThrow(AuthConfigError);
    expect(() => createAuth(db, { ...deps, env: { NODE_ENV: 'development', BETTER_AUTH_URL: 'https://api.example.com' } })).toThrow(AuthConfigError);
    expect(() => createAuth(db, { ...deps, env: { NODE_ENV: 'development' } })).not.toThrow();
  }, 30_000);

  it('parses WEB_ORIGINS once, with a default', () => {
    expect(parseWebOrigins({})).toEqual(['http://localhost:8081', 'http://127.0.0.1:8081']);
    expect(parseWebOrigins({ WEB_ORIGINS: ' https://a.test , ,https://b.test' })).toEqual(['https://a.test', 'https://b.test']);
  });

  it('keeps the console mailer printing DEV ONLY', async () => {
    const lines: string[] = [];
    await devConsoleMailer((l) => lines.push(l)).send({ to: 'a@b.c', subject: 's', text: 'code 123456', html: '' });
    expect(lines.join()).toContain('DEV ONLY');
  });
});
