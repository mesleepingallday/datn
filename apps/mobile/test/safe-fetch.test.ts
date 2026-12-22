import { describe, expect, it } from 'vitest';
import { authErrorInfo } from '../src/lib/auth-errors';
import { NETWORK_ERROR_CODE, networkSafeFetch } from '../src/lib/safe-fetch';

describe('networkSafeFetch', () => {
  it('passes a real response through', async () => {
    const ok = new Response('{"a":1}', { status: 200 });
    const f = networkSafeFetch((async () => ok) as typeof fetch);
    expect(await f('http://x')).toBe(ok);
  });
  it('turns a thrown fetch failure into a response the auth client reads as an error', async () => {
    const f = networkSafeFetch((async () => {
      throw new TypeError('fetch failed: java.net.ConnectException');
    }) as typeof fetch);
    const res = await f('http://x');
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe(NETWORK_ERROR_CODE);
    expect(authErrorInfo({ status: res.status, ...body }).key).toBe('auth.errors.network');
  });
  it('keeps a user abort as an abort', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const f = networkSafeFetch((async () => {
      throw abort;
    }) as typeof fetch);
    await expect(f('http://x')).rejects.toBe(abort);
  });
  it('gives up on a server that never answers, and reads it as a network error', async () => {
    const hangs = ((_url: string, init?: RequestInit) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      })) as unknown as typeof fetch;
    const res = await networkSafeFetch(hangs, 20)('http://x');
    expect(((await res.json()) as { code: string }).code).toBe(NETWORK_ERROR_CODE);
  }, 1000);
  it('still passes on an abort from the caller while waiting', async () => {
    const hangs = ((_url: string, init?: RequestInit) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      })) as unknown as typeof fetch;
    const caller = new AbortController();
    const pending = networkSafeFetch(hangs, 5000)('http://x', { signal: caller.signal });
    caller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  }, 1000);
});
