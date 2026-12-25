import { describe, expect, it } from 'vitest';
import { ApiError, createApi, withAuth } from '../src/lib/api';

const base = 'http://x:3000';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function recorder(res: () => Response | Promise<Response>) {
  const urls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return res();
  }) as typeof fetch;
  return { urls, fetchImpl };
}

describe('createApi', () => {
  it('encodes search query params', async () => {
    const { urls, fetchImpl } = recorder(() => json(200, []));
    await expect(createApi(base, fetchImpl).search({ from: 'HNO', to: 'Sài Gòn' })).resolves.toEqual([]);
    expect(urls[0]).toBe(`${base}/search?from=HNO&to=S%C3%A0i+G%C3%B2n`);
  });

  it('includes date when given', async () => {
    const { urls, fetchImpl } = recorder(() => json(200, []));
    await createApi(base, fetchImpl).search({ from: 'HNO', to: 'SGO', date: '2026-12-02' });
    expect(urls[0]).toBe(`${base}/search?from=HNO&to=SGO&date=2026-12-02`);
  });

  it('lists trains', async () => {
    const list = [{ code: 'SE1', nameVi: 'SE1', nameEn: 'SE1' }];
    const { urls, fetchImpl } = recorder(() => json(200, list));
    await expect(createApi(base, fetchImpl).trains()).resolves.toEqual(list);
    expect(urls[0]).toBe(`${base}/trains`);
  });

  it('reads the data status', async () => {
    const body = { sources: [], timetable: null };
    const { urls, fetchImpl } = recorder(() => json(200, body));
    await expect(createApi(base, fetchImpl).dataStatus()).resolves.toEqual(body);
    expect(urls[0]).toBe(`${base}/data/status`);
  });

  it('reports an old server without /data/status as 404', async () => {
    const { fetchImpl } = recorder(() => new Response('404 Not Found', { status: 404 }));
    await expect(createApi(base, fetchImpl).dataStatus()).rejects.toMatchObject({ status: 404 });
  });

  it('gives the network, and one line from an old server', async () => {
    const sent = { line: [], track: [], lines: [{ id: 'LC' }] };
    const now = recorder(() => json(200, sent));
    await expect(createApi(base, now.fetchImpl).network()).resolves.toEqual(sent);
    expect(now.urls).toEqual([`${base}/network`]);
    const old = recorder(() => json(200, { line: [{ code: 'HNO' }] }));
    const network = await createApi(base, old.fetchImpl).network();
    expect(network.lines.map((l) => l.id)).toEqual(['BN']);
  });

  it('asks for the trains now, or at a moment', async () => {
    const { fetchImpl, urls } = recorder(() => json(200, { runs: [] }));
    await createApi(base, fetchImpl).live();
    await createApi(base, fetchImpl).live(new Date('2026-12-24T12:05:00Z'));
    expect(urls).toEqual([`${base}/live`, `${base}/live?at=2026-12-24T12%3A05%3A00.000Z`]);
  });

  it('rejects with the server error code', async () => {
    const { fetchImpl } = recorder(() => json(404, { error: { code: 'TRAIN_NOT_FOUND', message: 'nope' } }));
    const err = await createApi(base, fetchImpl).train('SE1').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, code: 'TRAIN_NOT_FOUND' });
  });

  it('keeps candidates of an ambiguous station', async () => {
    const candidates = [{ code: 'A', nameVi: 'A', nameEn: 'A' }];
    const { fetchImpl } = recorder(() => json(400, { error: { code: 'AMBIGUOUS_STATION', message: 'm', candidates } }));
    const err = await createApi(base, fetchImpl).search({ from: 'x', to: 'y' }).catch((e) => e);
    expect(err.candidates).toEqual(candidates);
  });

  it('maps a fetch rejection to NETWORK', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    const err = await createApi(base, fetchImpl).stations().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('maps a timeout to NETWORK', async () => {
    const fetchImpl = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as typeof fetch;
    const err = await createApi(base, fetchImpl, 20).stations().catch((e) => e);
    expect(err).toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('maps a 200 non-JSON body to BAD_RESPONSE', async () => {
    const { fetchImpl } = recorder(() => new Response('<html>502</html>', { status: 200 }));
    const err = await createApi(base, fetchImpl).stations().catch((e) => e);
    expect(err).toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('maps a 502 HTML body to BAD_RESPONSE with status', async () => {
    const { fetchImpl } = recorder(() => new Response('<html>502</html>', { status: 502 }));
    const err = await createApi(base, fetchImpl).stations().catch((e) => e);
    expect(err).toMatchObject({ status: 502, code: 'BAD_RESPONSE' });
  });

  it('health is true on ok and false instead of throwing', async () => {
    const ok = recorder(() => json(200, { ok: true }));
    await expect(createApi(base, ok.fetchImpl).health()).resolves.toBe(true);
    const bad = (async () => {
      throw new TypeError('x');
    }) as typeof fetch;
    await expect(createApi(base, bad).health()).resolves.toBe(false);
  });

  it('treats a trailing slash on the base URL the same', async () => {
    const a = recorder(() => json(200, []));
    const b = recorder(() => json(200, []));
    await createApi('http://x:3000/', a.fetchImpl).stations('ha');
    await createApi('http://x:3000', b.fetchImpl).stations('ha');
    expect(a.urls[0]).toBe(b.urls[0]);
    expect(a.urls[0]).toBe('http://x:3000/stations?q=ha');
  });
});

describe('withAuth', () => {
  const seen: { url: string; cookie: string | null; credentials?: string }[] = [];
  const inner = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input), cookie: new Headers(init?.headers).get('cookie'), credentials: init?.credentials });
    return json(200, {});
  }) as typeof fetch;
  const hook = (over: Partial<import('../src/lib/api').AuthHook> = {}) => ({
    getCookie: async () => 'vr.session_token=abc',
    withCredentials: false,
    onUnauthorized: () => {},
    ...over,
  });

  it('sends the cookie to /chat only', async () => {
    seen.length = 0;
    const f = withAuth(inner, hook());
    await f(`${base}/chat`, { method: 'POST' });
    await f(`${base}/stations`);
    expect(seen[0]).toMatchObject({ cookie: 'vr.session_token=abc', credentials: 'omit' });
    expect(seen[1]!.cookie).toBeNull();
  });

  it('web: credentials include, no manual cookie', async () => {
    seen.length = 0;
    await withAuth(inner, hook({ getCookie: async () => null, withCredentials: true }))(`${base}/chat`, { method: 'POST' });
    expect(seen[0]).toMatchObject({ cookie: null, credentials: 'include' });
  });

  it('a 401 signs out as expired', async () => {
    let called = 0;
    const f = withAuth((async () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } })) as typeof fetch, hook({ onUnauthorized: () => called++ }));
    const res = await f(`${base}/chat`, { method: 'POST' });
    expect(res.status).toBe(401);
    expect(called).toBe(1);
    await f(`${base}/stations`);
    expect(called).toBe(1);
  });

  it('createApi accepts the hook', async () => {
    seen.length = 0;
    await createApi(base, inner, 1000, hook()).health();
    expect(seen[0]!.cookie).toBeNull();
  });
});
