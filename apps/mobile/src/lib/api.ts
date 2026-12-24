import type {
  ClockDto,
  IncidentDetailDto,
  IncidentSummaryDto,
  Journey,
  LiveSnapshotDto,
  LocalDate,
  NetworkStation,
  NoticeDto,
  RunDetailDto,
  Station,
  StationCall,
  Train,
  TrainRunsDto,
} from '@vr/core';

/** A journey as it travels over JSON: instants are ISO strings, not Dates. */
export type JourneyDto = Omit<Journey, 'departAt' | 'arriveAt'> & { departAt: string; arriveAt: string };

type Candidate = { code: string; nameVi: string; nameEn: string };

/**
 * Server errors keep the server's `error.code`. Client-made codes:
 * 'NETWORK' (fetch threw or timed out, status 0) and 'BAD_RESPONSE'
 * (body not JSON, or not the error envelope).
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly candidates?: Candidate[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type Api = {
  health(): Promise<boolean>;
  stations(q?: string): Promise<Station[]>;
  station(code: string): Promise<Station>;
  stationTrains(code: string): Promise<StationCall[]>;
  trains(): Promise<Candidate[]>;
  train(code: string): Promise<Train>;
  search(p: { from: string; to: string; date?: LocalDate }): Promise<JourneyDto[]>;
  network(): Promise<NetworkStation[]>;
  /** `/network` with the optional track polyline ([lng, lat] pairs; absent on an old server). */
  networkWithTrack(): Promise<NetworkResponse>;
  clock(): Promise<ClockDto>;
  live(): Promise<LiveSnapshotDto>;
  trainRuns(code: string): Promise<TrainRunsDto>;
  trainLive(code: string, date?: LocalDate): Promise<RunDetailDto>;
  incidents(active?: boolean): Promise<IncidentSummaryDto[]>;
  incident(id: string): Promise<IncidentDetailDto>;
  notices(since: string): Promise<NoticeDto[]>;
  dataStatus(): Promise<DataStatusDto>;
};

/** `GET /data/status`: how fresh the server's data is. */
export type DataStatusDto = {
  sources: { id: string; name: string; kind: string; lastSuccessAt: string | null }[];
  timetable: { lastSeenAt: string; changedAt: string | null } | null;
};

export type NetworkResponse = { line: NetworkStation[]; track?: [number, number][] };

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

export function errorEnvelope(value: unknown): { code: string; message: string; candidates?: Candidate[] } | null {
  if (typeof value !== 'object' || value === null) return null;
  const e = (value as { error?: unknown }).error;
  if (typeof e !== 'object' || e === null) return null;
  const { code, message, candidates } = e as { code?: unknown; message?: unknown; candidates?: unknown };
  if (typeof code !== 'string') return null;
  return {
    code,
    message: typeof message === 'string' ? message : code,
    candidates: Array.isArray(candidates) ? (candidates as Candidate[]) : undefined,
  };
}

/** What the app does to requests that need the signed-in session (today: `/chat`). */
export type AuthHook = {
  /** Native: the stored session cookie, sent as a Cookie header. Null on the web, where the browser sends its own. */
  getCookie(): Promise<string | null>;
  /** Web: send the browser's cookie with the request. */
  withCredentials: boolean;
  /** The server answered 401: the session is gone. */
  onUnauthorized(): void;
};

/** Paths that need the session; every other call is a public read and goes out untouched. */
const SESSION_PATHS = ['/chat'];

function pathOf(input: Parameters<typeof fetch>[0]): string {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  try {
    return new URL(raw).pathname.replace(/\/+$/, '');
  } catch {
    return raw;
  }
}

/** Wraps `fetchImpl` so requests to a session path carry the session, and a 401 reports it. */
export function withAuth(fetchImpl: typeof fetch, hook: AuthHook): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    if (!SESSION_PATHS.some((p) => pathOf(input).endsWith(p))) return fetchImpl(input, init);
    const headers = new Headers(init?.headers);
    const cookie = await hook.getCookie();
    if (cookie) headers.set('cookie', cookie);
    const res = await fetchImpl(input, {
      ...init,
      headers,
      credentials: hook.withCredentials ? 'include' : 'omit',
    });
    if (res.status === 401) hook.onUnauthorized();
    return res;
  }) as typeof fetch;
}

export function createApi(baseUrl: string, fetchImpl: typeof fetch = fetch, timeoutMs = 10_000, auth?: AuthHook): Api {
  const base = baseUrl.replace(/\/+$/, '');
  if (auth) fetchImpl = withAuth(fetchImpl, auth);

  async function request<T>(path: string, params?: Record<string, string | undefined>): Promise<T> {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined) query.set(k, v);
    const qs = query.toString();
    const url = `${base}${path}${qs ? `?${qs}` : ''}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let status: number;
    let text: string;
    try {
      const res = await fetchImpl(url, { signal: controller.signal });
      status = res.status;
      text = await res.text();
    } catch {
      throw new ApiError(0, 'NETWORK', 'Network request failed');
    } finally {
      clearTimeout(timer);
    }

    const parsed = parseJson(text);
    if (status >= 200 && status < 300) {
      if (!parsed.ok) throw new ApiError(status, 'BAD_RESPONSE', 'Response was not JSON');
      return parsed.value as T;
    }
    const envelope = parsed.ok ? errorEnvelope(parsed.value) : null;
    if (!envelope) throw new ApiError(status, 'BAD_RESPONSE', `Unexpected response (HTTP ${status})`);
    throw new ApiError(status, envelope.code, envelope.message, envelope.candidates);
  }

  const seg = encodeURIComponent;
  return {
    health: () =>
      request<{ ok?: boolean }>('/health').then(
        (b) => b.ok === true,
        () => false,
      ),
    stations: (q) => request('/stations', { q }),
    station: (code) => request(`/stations/${seg(code)}`),
    stationTrains: (code) => request(`/stations/${seg(code)}/trains`),
    trains: () => request('/trains'),
    train: (code) => request(`/trains/${seg(code)}`),
    search: ({ from, to, date }) => request('/search', { from, to, date }),
    network: () => request<NetworkResponse>('/network').then((b) => b.line),
    networkWithTrack: () => request<NetworkResponse>('/network'),
    clock: () => request('/clock'),
    live: () => request('/live'),
    trainRuns: (code) => request(`/trains/${seg(code)}/runs`),
    trainLive: (code, date) => request(`/trains/${seg(code)}/live`, { date }),
    incidents: (active) => request('/incidents', { active: active ? '1' : undefined }),
    incident: (id) => request(`/incidents/${seg(id)}`),
    notices: (since) => request('/notices', { since }),
    dataStatus: () => request('/data/status'),
  };
}
