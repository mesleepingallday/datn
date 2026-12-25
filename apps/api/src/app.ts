import { stationCalls } from '@vr/core';
import { getStation, listStations, listTrains, type Db } from '@vr/db';
import { Hono, type Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { adminGate } from './admin/access';
import { ADMIN_DIST, adminHeaders, registerAdminPage } from './admin/page';
import { registerAdminRoutes } from './admin/routes';
import { runAgent } from './assistant/agent';
import type { LlmClient } from './assistant/llm';
import { DemoClock } from './clock';
import { parseWebOrigins } from './auth/env';
import { CLIENT_IP_HEADER, type Auth } from './auth/auth';
import { requireSession } from './auth/session';
import { ApiError, numberParam, parseQuery, unwrap } from './http';
import { nearestStations, searchTrips, trainByCode } from './services';
import { registerDataStatusRoute, registerIngestOpsRoutes } from './ingest/ops';
import type { IngestRunner } from './ingest/runner';
import { LiveBus } from './live/bus';
import { registerOpsRoutes } from './live/ops';
import { registerLiveRoutes } from './live/routes';
import { createLiveService, type LiveService } from './live/service';
import { loggable } from './log';
import { registerShareRoutes } from './share/routes';
import { filterStations } from './stations';

const nearestQuery = z.object({
  lat: numberParam(z.number().min(-90).max(90)),
  lng: numberParam(z.number().min(-180).max(180)),
  limit: numberParam(z.number().int().min(1).max(20)).optional(),
});

const searchQuery = z.object({
  from: z.string().trim().min(1),
  to: z.string().trim().min(1),
  date: z.string().optional(),
});

/** Assistant text is the app's own earlier output: truncate it rather than reject the whole chat. */
const chatMessage = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), text: z.string().trim().min(1).max(4000) }),
  z.object({
    role: z.literal('assistant'),
    text: z
      .string()
      .trim()
      .min(1)
      .transform((s) => s.slice(0, 4000)),
  }),
]);

const chatBody = z.object({
  messages: z
    .array(chatMessage)
    .min(1)
    .max(24)
    .refine((m) => m.at(-1)?.role === 'user', 'last message must be from the user'),
  lang: z.enum(['vi', 'en']).default('vi'),
});

export type AppOptions = {
  /** The assistant's model. Without one, POST /chat answers 503. */
  llm?: LlmClient | null;
  /** The time source of every read; defaults to `clock.now()`, else real time. */
  now?: () => Date;
  /** The demo clock, for `/clock`'s demo and speed. */
  clock?: DemoClock | null;
  /** Live events fanned out to `/live/stream`; a private bus when omitted. */
  bus?: LiveBus;
  /** The live read model, when something else shares it; the app makes its own when omitted. */
  live?: LiveService;
  /** Real-data ingestion, for `/ops/ingest/*`. */
  ingest?: IngestRunner;
  /** Whether incidents from the news are published: `INGEST_NEWS=on`. */
  publishesNews?: boolean;
  /** Interval of SSE heartbeats on `/live/stream` (default 15 s). */
  heartbeatMs?: number;
  /** `OPS_KEY` for `/ops/*` (header `x-ops-key`); unset or empty answers 404 there. */
  opsKey?: string | null | undefined;
  /** Accounts. Null: `/api/auth/*` answers 503 and `POST /chat` is refused. */
  auth?: Auth | null | undefined;
  /** Origins that may send credentialed requests (default: the Expo web dev server). */
  webOrigins?: string[] | undefined;
  /** The caller's address; defaults to the socket's. Tests inject one. */
  clientIp?: ((c: Context) => string | undefined) | undefined;
  /** Public base of share links (`PUBLIC_BASE_URL`); null: the request's own URL. */
  publicBase?: string | null | undefined;
  /** Reverse proxies in front of the server (`TRUST_PROXY_HOPS`); 0 (default) ignores X-Forwarded-For. */
  trustProxyHops?: number | undefined;
  /** The admin page and its API at `/admin`, for these accounts (`ADMIN_EMAILS`) on this machine. Without any, 404. */
  admin?: { emails: string[]; distDir?: string; realNow?: () => Date } | undefined;
};

/** `TRUST_PROXY_HOPS` as a non-negative integer; anything else is 0 (off). */
export function parseTrustProxyHops(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** The n-th entry from the right of X-Forwarded-For (each trusted proxy appends the address it saw), else the socket's. */
export function forwardedClientIp(xff: string | null | undefined, hops: number, socket: string | undefined): string | undefined {
  if (hops <= 0) return socket;
  const parts = (xff ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - hops] ?? socket;
}

function socketIp(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
}

export function createApp(db: Db, opts: AppOptions = {}): Hono {
  const { llm = null, bus = new LiveBus(), heartbeatMs = 15_000, opsKey = null, auth = null, webOrigins = parseWebOrigins({}) } = opts;
  // The scenario controls drive a clock: give them one (real time until a start) when none is passed.
  const clock = opts.clock ?? (opsKey ? new DemoClock() : null);
  const now = opts.now ?? (clock ? () => clock.now() : () => new Date());
  const live = opts.live ?? createLiveService(db, { now, clock });
  const app = new Hono();
  const hops = opts.trustProxyHops ?? parseTrustProxyHops(process.env.TRUST_PROXY_HOPS);
  const clientIp = opts.clientIp ?? ((c: Context) => forwardedClientIp(c.req.header('x-forwarded-for'), hops, socketIp(c)));

  // Public reads work from any origin; only the allowlisted web origins may send credentials (the session cookie).
  app.use(
    '*',
    cors({
      origin: (origin) => (webOrigins.includes(origin) ? origin : '*'),
      credentials: true,
      allowHeaders: ['content-type', 'authorization', 'x-lang', 'x-ops-key', 'expo-origin'],
      exposeHeaders: ['set-auth-token'],
    }),
  );

  app.on(['GET', 'POST'], '/api/auth/*', (c) => {
    if (!auth) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Accounts are not configured on this server');
    // Overwrite any client-sent value: the rate limiter must key on the socket address, not on X-Forwarded-For.
    const headers = new Headers(c.req.raw.headers);
    headers.delete(CLIENT_IP_HEADER);
    const ip = clientIp(c);
    if (ip) headers.set(CLIENT_IP_HEADER, ip);
    return auth.handler(new Request(c.req.raw, { headers }));
  });

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/stations', async (c) => {
    const q = c.req.query('q') ?? '';
    return c.json(filterStations(await listStations(db), q));
  });

  // Must be registered before /stations/:code.
  app.get('/stations/nearest', async (c) => {
    const { lat, lng, limit = 3 } = parseQuery(nearestQuery, c.req.query());
    return c.json(await nearestStations(db, lat, lng, limit));
  });

  app.get('/stations/:code', async (c) => {
    const station = await getStation(db, c.req.param('code').toUpperCase());
    if (!station) throw new ApiError(404, 'STATION_NOT_FOUND', 'Station not found');
    return c.json(station);
  });

  app.get('/stations/:code/trains', async (c) => {
    const code = c.req.param('code').toUpperCase();
    if (!(await getStation(db, code))) throw new ApiError(404, 'STATION_NOT_FOUND', 'Station not found');
    return c.json(stationCalls(await listTrains(db), code));
  });

  app.get('/network', async (c) => {
    return c.json(await live.network());
  });

  app.get('/trains', async (c) => {
    const all = await listTrains(db);
    return c.json(all.map((t) => ({ code: t.code, nameVi: t.nameVi, nameEn: t.nameEn, lineId: t.lineId })));
  });

  app.get('/trains/:code', async (c) => {
    return c.json(unwrap(await trainByCode(db, c.req.param('code'))));
  });

  app.get('/search', async (c) => {
    const q = parseQuery(searchQuery, c.req.query());
    return c.json(unwrap(await searchTrips(db, q, now())).journeys);
  });

  registerLiveRoutes(app, { live, now, bus, heartbeatMs });
  registerShareRoutes(app, { db, live, now, publicBase: opts.publicBase ?? null });
  registerDataStatusRoute(app, db, opts.publishesNews ?? false);
  if (clock) {
    registerOpsRoutes(app, { db, live, clock, bus, opsKey }); // checks the key for all of /ops/*
    registerIngestOpsRoutes(app, { db, ingest: opts.ingest, live, bus });
  }

  const { emails = [], distDir = ADMIN_DIST, realNow = () => new Date() } = opts.admin ?? {};
  app.use('/admin/*', adminGate({ emails, clientIp }), adminHeaders); // `/admin` too
  registerAdminRoutes(app, { db, auth, emails, realNow, live, clock, ingest: opts.ingest });
  registerAdminPage(app, distDir);

  app.post('/chat', requireSession(auth), async (c) => {
    if (!llm) throw new ApiError(503, 'ASSISTANT_UNAVAILABLE', 'The assistant is not configured');
    const json: unknown = await c.req.json().catch(() => undefined);
    const parsed = chatBody.safeParse(json);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_BODY', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    const { messages, lang } = parsed.data;
    return streamSSE(c, async (stream) => {
      const ctrl = new AbortController();
      stream.onAbort(() => ctrl.abort());
      for await (const { type, ...payload } of runAgent({ llm, db, history: messages, lang, now: now(), demo: clock?.demo ?? false, publishesNews: opts.publishesNews ?? false, signal: ctrl.signal })) {
        if (ctrl.signal.aborted) break;
        await stream.writeSSE({ event: type, data: JSON.stringify(payload) });
      }
    });
  });

  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      const candidates = err.candidates ? { candidates: err.candidates } : {};
      return c.json({ error: { code: err.code, message: err.message, ...candidates } }, err.status);
    }
    console.error(loggable(err));
    return c.json({ error: { code: 'INTERNAL', message: 'Internal error' } }, 500);
  });

  return app;
}
