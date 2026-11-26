import { isValidLocalDate, lineOrder, searchJourneys, stationCalls, vnToday } from '@vr/core';
import { getStation, getTrain, listStations, listTrains, loadTrainsServing, type Db, type Station } from '@vr/db';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { filterStations, haversineKm, resolveStation } from './stations';

type Candidate = Pick<Station, 'code' | 'nameVi' | 'nameEn'>;

class ApiError extends Error {
  constructor(
    readonly status: 400 | 404,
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

/** resolveStation, mapped to 404 STATION_NOT_FOUND / 400 AMBIGUOUS_STATION. */
async function resolveOrThrow(db: Db, input: string): Promise<Station> {
  const r = await resolveStation(db, input);
  if (r.kind === 'found') return r.station;
  if (r.kind === 'none') throw new ApiError(404, 'STATION_NOT_FOUND', `Station not found: ${input}`);
  throw new ApiError(
    400,
    'AMBIGUOUS_STATION',
    `Station "${input}" is ambiguous: ${r.candidates.map((s) => s.nameVi).join(', ')}`,
    r.candidates.map(({ code, nameVi, nameEn }) => ({ code, nameVi, nameEn })),
  );
}

export function createApp(db: Db): Hono {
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
    const ranked = (await listStations(db))
      .map((s) => ({ ...s, distanceKm: Math.round(haversineKm(lat, lng, s.lat, s.lng) * 10) / 10 }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
    return c.json(ranked.slice(0, limit));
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

  app.get('/trains/:code', async (c) => {
    // "SE 1", "se-1" -> "SE1"
    const train = await getTrain(db, c.req.param('code').replace(/[\s-]+/g, '').toUpperCase());
    if (!train) throw new ApiError(404, 'TRAIN_NOT_FOUND', 'Train not found');
    return c.json(train);
  });

  app.get('/search', async (c) => {
    const q = parseQuery(searchQuery, c.req.query());
    const date = q.date || vnToday();
    if (!isValidLocalDate(date)) throw new ApiError(400, 'INVALID_DATE', 'date must be a valid YYYY-MM-DD');
    const [from, to] = await Promise.all([resolveOrThrow(db, q.from), resolveOrThrow(db, q.to)]);
    if (from.code === to.code) throw new ApiError(400, 'SAME_STATION', 'from and to must differ');
    const trains = await loadTrainsServing(db, from.code, to.code);
    return c.json(searchJourneys(trains, from.code, to.code, date));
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
