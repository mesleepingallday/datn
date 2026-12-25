/** Gets the text at `url`; only the hosts in `hosts` may be reached. */
export type FetchText = (url: string, hosts: readonly string[]) => Promise<string>;

export class IngestHttpError extends Error {
  constructor(
    readonly code: 'HOST' | 'STATUS' | 'TIMEOUT' | 'TOO_LARGE' | 'NETWORK',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'IngestHttpError';
  }
}

const USER_AGENT = 'TimetableSync/1.0 (non-commercial; low volume)';
/** For the whole fetch: redirects and body included. */
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** `url` (resolved against `base`) if it is https, on the default port and on an allowed host. */
function allowed(url: string, hosts: readonly string[], base?: URL): URL {
  const u = URL.parse(url, base);
  if (!u || u.protocol !== 'https:' || u.port !== '' || !hosts.includes(u.hostname)) {
    throw new IngestHttpError('HOST', `URL not allowed: ${url}`);
  }
  return u;
}

/** Stops the download of a body nobody will read. */
function discard(res: Response): void {
  res.body?.cancel().catch(() => {});
}

async function readText(res: Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) {
      reader.cancel().catch(() => {});
      throw new IngestHttpError('TOO_LARGE', `Body is larger than ${MAX_BYTES} bytes`);
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function createFetchText(fetchImpl: typeof fetch = fetch): FetchText {
  return async (url, hosts) => {
    let target = allowed(url, hosts);
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      // Redirects are followed by hand, so that each host is checked before it is called.
      for (let redirects = 0; ; redirects++) {
        const res = await fetchImpl(target.href, { headers: { 'User-Agent': USER_AGENT }, redirect: 'manual', signal });
        if (res.ok) return await readText(res);
        discard(res);
        const location = REDIRECTS.has(res.status) ? res.headers.get('location') : null;
        if (location === null || redirects === MAX_REDIRECTS) {
          throw new IngestHttpError('STATUS', `HTTP ${res.status} from ${target.href}`);
        }
        target = allowed(location, hosts, target);
      }
    } catch (cause) {
      if (cause instanceof IngestHttpError) throw cause;
      if (signal.aborted) throw new IngestHttpError('TIMEOUT', `No complete answer from ${target.href} in time`, { cause });
      throw new IngestHttpError('NETWORK', `Could not fetch ${target.href}`, { cause });
    }
  };
}
