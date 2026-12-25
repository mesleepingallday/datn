import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetchText, IngestHttpError } from '../src/ingest/http';
import { SOURCES } from '../src/ingest/sources';

const HOSTS = ['news.example', 'www.news.example'];
const URL_ = 'https://news.example/rss';
const MAX = 2 * 1024 * 1024;

type Call = { url: string; init: RequestInit };

/** A fake fetch that answers each call with the next reply and records the call. */
function fakeFetch(...replies: ((signal: AbortSignal) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    const reply = replies[calls.length - 1];
    if (!reply) throw new Error('unexpected call');
    return reply(init.signal!);
  }) as typeof fetch;
  return { fetchText: createFetchText(impl), calls };
}

const ok = (body: ConstructorParameters<typeof Response>[0]) => () => new Response(body);
const redirect = (location: string, status = 302) => () => new Response(null, { status, headers: { location } });

/** A body sent in the given chunks; `cancelled` tells whether the reader gave up on it. */
function chunked(chunks: Uint8Array[], init?: ResponseInit) {
  const state = { cancelled: false };
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      const chunk = chunks[i++];
      if (chunk) c.enqueue(chunk);
      else c.close();
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { reply: () => new Response(body, init), state };
}

const failsWith = async (p: Promise<string>, code: IngestHttpError['code']) => {
  const e: unknown = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(IngestHttpError);
  expect((e as IngestHttpError).code).toBe(code);
};

/** Makes the 10 s limit pass after 20 ms; returns the limits that were asked for. */
function shortTimeout() {
  const real = AbortSignal.timeout.bind(AbortSignal);
  const asked: number[] = [];
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    asked.push(ms);
    return real(20);
  });
  return asked;
}

const untilAborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

afterEach(() => vi.restoreAllMocks());

describe('createFetchText', () => {
  it('returns the text of a 200 and sends the fixed User-Agent', async () => {
    const { fetchText, calls } = fakeFetch(ok('Đường sắt'));
    await expect(fetchText(URL_, HOSTS)).resolves.toBe('Đường sắt');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(URL_);
    expect(new Headers(calls[0]!.init.headers).get('user-agent')).toBe('TimetableSync/1.0 (non-commercial; low volume)');
    expect(calls[0]!.init.redirect).toBe('manual');
  });

  it('decodes UTF-8 characters that are split between chunks', async () => {
    const bytes = new TextEncoder().encode('tàu Huế');
    const { fetchText } = fakeFetch(chunked([...bytes].map((b) => new Uint8Array([b]))).reply);
    await expect(fetchText(URL_, HOSTS)).resolves.toBe('tàu Huế');
  });

  it.each([404, 500, 304])('fails with STATUS on %i and cancels the body', async (status) => {
    const body = status === 304 ? null : chunked([new Uint8Array(1)], { status });
    const { fetchText } = fakeFetch(body ? body.reply : () => new Response(null, { status }));
    await failsWith(fetchText(URL_, HOSTS), 'STATUS');
    if (body) expect(body.state.cancelled).toBe(true);
  });

  it.each([
    'https://evil.example/rss',
    'https://news.example.evil.example/rss',
    'https://sub.news.example/rss',
    'http://news.example/rss',
    'https://news.example:8443/rss',
    'not a url',
  ])('fails with HOST for %s without calling fetch', async (url) => {
    const { fetchText, calls } = fakeFetch();
    await failsWith(fetchText(url, HOSTS), 'HOST');
    expect(calls).toHaveLength(0);
  });

  it('follows up to 3 redirects, absolute or relative', async () => {
    const { fetchText, calls } = fakeFetch(
      redirect('https://www.news.example/a', 301),
      redirect('/b', 307),
      redirect('c', 308),
      ok('done'),
    );
    await expect(fetchText(URL_, HOSTS)).resolves.toBe('done');
    expect(calls.map((c) => c.url)).toEqual([
      URL_,
      'https://www.news.example/a',
      'https://www.news.example/b',
      'https://www.news.example/c',
    ]);
  });

  it('fails with STATUS on a fourth redirect', async () => {
    const { fetchText, calls } = fakeFetch(redirect('/1'), redirect('/2'), redirect('/3'), redirect('/4'));
    await failsWith(fetchText(URL_, HOSTS), 'STATUS');
    expect(calls).toHaveLength(4);
  });

  it('fails with STATUS on a redirect without Location', async () => {
    const { fetchText } = fakeFetch(() => new Response(null, { status: 302 }));
    await failsWith(fetchText(URL_, HOSTS), 'STATUS');
  });

  it.each(['https://evil.example/rss', 'http://news.example/rss'])(
    'fails with HOST on a redirect to %s and does not follow it',
    async (location) => {
      const { fetchText, calls } = fakeFetch(redirect(location));
      await failsWith(fetchText(URL_, HOSTS), 'HOST');
      expect(calls).toHaveLength(1);
    },
  );

  it('accepts a body of exactly 2 MB', async () => {
    const { fetchText } = fakeFetch(ok(new Uint8Array(MAX).fill(97)));
    await expect(fetchText(URL_, HOSTS)).resolves.toHaveLength(MAX);
  });

  it('fails with TOO_LARGE at 2 MB + 1 byte, whatever content-length says, and cancels the body', async () => {
    const body = chunked([new Uint8Array(MAX), new Uint8Array(1), new Uint8Array(1)], { headers: { 'content-length': '10' } });
    const { fetchText } = fakeFetch(body.reply);
    await failsWith(fetchText(URL_, HOSTS), 'TOO_LARGE');
    expect(body.state.cancelled).toBe(true);
  });

  it('fails with NETWORK when fetch fails', async () => {
    const { fetchText } = fakeFetch(() => Promise.reject(new TypeError('fetch failed')));
    await failsWith(fetchText(URL_, HOSTS), 'NETWORK');
  });

  it('fails with NETWORK when the body breaks off', async () => {
    const body = new ReadableStream({ pull: (c) => c.error(new TypeError('terminated')) });
    const { fetchText } = fakeFetch(ok(body));
    await failsWith(fetchText(URL_, HOSTS), 'NETWORK');
  });

  it('fails with TIMEOUT after 10 s without an answer', async () => {
    const asked = shortTimeout();
    const { fetchText } = fakeFetch(untilAborted);
    await failsWith(fetchText(URL_, HOSTS), 'TIMEOUT');
    expect(asked).toEqual([10_000]);
  });

  it('counts redirects and the body in the same 10 s, and fails with TIMEOUT while reading', async () => {
    const asked = shortTimeout();
    const { fetchText, calls } = fakeFetch(redirect('/slow'), (signal) => {
      // Like real fetch: an abort errors the body stream.
      const body = new ReadableStream({ start: (c) => signal.addEventListener('abort', () => c.error(signal.reason)) });
      return new Response(body);
    });
    await failsWith(fetchText(URL_, HOSTS), 'TIMEOUT');
    expect(asked).toEqual([10_000]);
    expect(calls[1]!.init.signal).toBe(calls[0]!.init.signal);
  });
});

describe('SOURCES', () => {
  const MIN = 60_000;

  it('lists the five sources with their kind and period', () => {
    expect(SOURCES.map((s) => [s.id, s.kind, s.everyMs, s.url])).toEqual([
      ['giotaugiave', 'timetable', 360 * MIN, 'https://giotaugiave.dsvn.vn/api/banggiotau'],
      ['tuoitre', 'rss', 10 * MIN, 'https://tuoitre.vn/rss/thoi-su.rss'],
      ['vnexpress', 'rss', 10 * MIN, 'https://vnexpress.net/rss/thoi-su.rss'],
      ['baochinhphu', 'rss', 10 * MIN, 'https://baochinhphu.vn/rss'],
      ['vr', 'html', 30 * MIN, 'https://vr.com.vn/'],
    ]);
  });

  it('allows only the source host and its www form', () => {
    expect(Object.fromEntries(SOURCES.map((s) => [s.id, s.hosts]))).toEqual({
      giotaugiave: ['giotaugiave.dsvn.vn'],
      tuoitre: ['tuoitre.vn', 'www.tuoitre.vn'],
      vnexpress: ['vnexpress.net', 'www.vnexpress.net'],
      baochinhphu: ['baochinhphu.vn', 'www.baochinhphu.vn'],
      vr: ['vr.com.vn', 'www.vr.com.vn'],
    });
  });
});
