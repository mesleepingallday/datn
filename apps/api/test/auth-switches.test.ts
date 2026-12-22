import { describe, expect, it } from 'vitest';
import { forwardedClientIp, parseTrustProxyHops } from '../src/app';
import { safetySwitches } from '../src/auth/auth';

describe('AUTH_RATE_LIMIT / HIBP_CHECK switches', () => {
  const off = { AUTH_RATE_LIMIT: 'off', HIBP_CHECK: 'off' };
  it('are honoured under NODE_ENV=test and local development', () => {
    expect(safetySwitches({ ...off, NODE_ENV: 'test' })).toMatchObject({ rateLimitOff: true, hibpOff: true, ignored: [] });
    expect(safetySwitches({ ...off, NODE_ENV: 'development' })).toMatchObject({ rateLimitOff: true, hibpOff: true });
  });
  it('are ignored (and reported) in production, unset env, or development behind a public URL', () => {
    for (const e of [{ NODE_ENV: 'production' }, {}, { NODE_ENV: 'development', BETTER_AUTH_URL: 'https://api.example.com' }]) {
      expect(safetySwitches({ ...off, ...e })).toEqual({ rateLimitOff: false, hibpOff: false, ignored: ['AUTH_RATE_LIMIT=off', 'HIBP_CHECK=off'] });
    }
  });
});

describe('TRUST_PROXY_HOPS', () => {
  it('parses to a non-negative integer, else 0', () => {
    expect(['2', '0', '-1', 'x', '1.5', undefined].map(parseTrustProxyHops)).toEqual([2, 0, 0, 0, 0, 0]);
  });
  it('off: the socket address, whatever X-Forwarded-For says', () => {
    expect(forwardedClientIp('6.6.6.6', 0, '10.0.0.1')).toBe('10.0.0.1');
  });
  it('n>0: the n-th entry from the right, so a spoofed left entry is ignored', () => {
    expect(forwardedClientIp('6.6.6.6, 1.1.1.1, 2.2.2.2', 1, '10.0.0.1')).toBe('2.2.2.2');
    expect(forwardedClientIp('6.6.6.6, 1.1.1.1, 2.2.2.2', 2, '10.0.0.1')).toBe('1.1.1.1');
  });
  it('falls back to the socket when there are fewer entries than hops or no header', () => {
    expect(forwardedClientIp('1.1.1.1', 2, '10.0.0.1')).toBe('10.0.0.1');
    expect(forwardedClientIp(undefined, 1, '10.0.0.1')).toBe('10.0.0.1');
  });
});
