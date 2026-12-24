import { describe, expect, it, vi } from 'vitest';
import { api, ApiFailure, errorText } from '../src/lib/api';

function answer(body: BodyInit | null, status = 200) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const failure = async (promise: Promise<unknown>): Promise<ApiFailure> => {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(ApiFailure);
  return err as ApiFailure;
};

describe('api', () => {
  it('reads JSON from a path under /admin/api, with the cookies of this site', async () => {
    const fetch = answer('{"name":"Ga"}');
    expect(await api('/me')).toEqual({ name: 'Ga' });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/admin/api/me');
    expect(init).toMatchObject({ method: 'GET', credentials: 'same-origin' });
    expect(init?.body).toBeUndefined();
  });

  it('sends a body as JSON', async () => {
    const fetch = answer('{}');
    await api('/accounts/a1/ban', { method: 'POST', body: { reason: 'Spam' } });
    const init = fetch.mock.calls[0]![1]!;
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"reason":"Spam"}');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
  });

  it('takes the code of our error body, and of Better Auth\'s', async () => {
    answer('{"error":{"code":"ALREADY_BANNED","message":"The account is already banned"}}', 409);
    expect(await failure(api('/x'))).toMatchObject({ status: 409, code: 'ALREADY_BANNED' });
    answer('{"code":"BANNED_USER","message":"You have been banned"}', 403);
    expect(await failure(api('/x'))).toMatchObject({ status: 403, code: 'BANNED_USER' });
  });

  it.each(['<h1>Bad gateway</h1>', '', 'null', '{"error":"no"}'])('takes the status when the error body is %j', async (body) => {
    answer(body, 502);
    expect(await failure(api('/x'))).toMatchObject({ status: 502, code: 'HTTP_502' });
  });

  it('refuses a good answer that is not JSON', async () => {
    answer('<!doctype html>');
    expect(await failure(api('/x'))).toMatchObject({ status: 200, code: 'BAD_ANSWER' });
  });

  it('says NETWORK when there is no answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await failure(api('/x'))).toMatchObject({ status: 0, code: 'NETWORK' });
  });
});

describe('errorText', () => {
  it('explains a known code, whatever the message is', () => {
    expect(errorText(new ApiFailure(409, 'ALREADY_BANNED', 'raw'))).toBe('Tài khoản này đã bị khóa từ trước.');
    expect(errorText(new ApiFailure(0, 'NETWORK'))).toMatch(/^Không kết nối được máy chủ/);
  });
  it('takes a gateway error for no answer: the proxy of Vite gives one when the API is stopped', () => {
    for (const status of [502, 504]) expect(errorText(new ApiFailure(status, `HTTP_${status}`))).toBe(errorText(new ApiFailure(0, 'NETWORK')));
  });
  it('explains a request that the server does not understand', () => {
    for (const code of ['INVALID_BODY', 'INVALID_QUERY']) expect(errorText(new ApiFailure(400, code))).toMatch(/^Máy chủ không hiểu yêu cầu/);
  });
  it('goes by the status for an unknown code', () => {
    expect(errorText(new ApiFailure(429, 'HTTP_429'))).toMatch(/quá nhiều lần/);
    expect(errorText(new ApiFailure(500, 'INTERNAL', 'raw secret'))).toMatch(/^Máy chủ gặp lỗi/);
  });
  it('never shows the raw message', () => {
    for (const err of [new ApiFailure(418, 'TEAPOT', 'raw secret'), new Error('raw secret'), 'raw secret', undefined]) {
      expect(errorText(err)).toBe('Có lỗi xảy ra. Hãy thử lại.');
    }
  });
});
