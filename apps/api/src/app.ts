import { lineOrder, stationCalls } from '@vr/core';
import { getStation, listStations, listTrains, type Db, type Station } from '@vr/db';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { runAgent } from './assistant/agent';
import type { LlmClient } from './assistant/llm';
import { errorStatus, nearestStations, searchTrips, trainByCode, type ServiceResult } from './services';
import { filterStations } from './stations';

type Candidate = Pick<Station, 'code' | 'nameVi' | 'nameEn'>;

class ApiError extends Error {
  constructor(
    readonly status: 400 | 404 | 503,
    readonly code: string,
    message: string,
    readonly candidates?: Candidate[],
  ) {
    super(message);
  }
}

function parseQuery<T extends z.ZodType>(schema: T, query: unknown): z.infer<T> {
  const r = schema.safeParse(query);
  if (!r.success) {
    throw new ApiError(400, 'INVALID_QUERY', r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  return r.data;
}

/** A numeric query param. Empty or whitespace is rejected (z.coerce.number would read it as 0). */
const numberParam = (n: z.ZodNumber) => z.string().trim().min(1, 'must not be empty').transform(Number).pipe(n);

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

/** Unwraps a service result, mapping errors to ApiError. */
function unwrap<T>(r: ServiceResult<T>): T {
  if (r.ok) return r.value;
  throw new ApiError(errorStatus(r.code), r.code, r.message, r.candidates);
}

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
  /** The clock, for tests. */
  now?: () => Date;
};

export function createApp(db: Db, opts: AppOptions = {}): Hono {
  const { llm = null, now = () => new Date() } = opts;
  const app = new Hono();

  app.use('*', cors());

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
    const [stations, trains] = await Promise.all([listStations(db), listTrains(db)]);
    return c.json({ line: lineOrder(trains, stations) });
  });

  app.get('/trains', async (c) => {
    const all = await listTrains(db);
    return c.json(all.map((t) => ({ code: t.code, nameVi: t.nameVi, nameEn: t.nameEn })));
  });

  app.get('/trains/:code', async (c) => {
    return c.json(unwrap(await trainByCode(db, c.req.param('code'))));
  });

  app.get('/search', async (c) => {
    const q = parseQuery(searchQuery, c.req.query());
    return c.json(unwrap(await searchTrips(db, q)).journeys);
  });

  app.post('/chat', async (c) => {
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
      for await (const { type, ...payload } of runAgent({ llm, db, history: messages, lang, now: now(), signal: ctrl.signal })) {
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
    console.error(err);
    return c.json({ error: { code: 'INTERNAL', message: 'Internal error' } }, 500);
  });

  return app;
}
