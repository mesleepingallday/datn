import { isValidLocalDate, searchJourneys, vnToday } from '@vr/core';
import { getStation, getTrain, listStations, loadTrainsServing, type Db } from '@vr/db';
import { Hono } from 'hono';
import { z } from 'zod';
import { filterStations, haversineKm, resolveStation } from './stations';

class ApiError extends Error {
  constructor(
    readonly status: 400 | 404,
    readonly code: string,
    message: string,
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

const nearestQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  limit: z.coerce.number().int().min(1).max(20).default(3),
});

const searchQuery = z.object({
  from: z.string().trim().min(1),
  to: z.string().trim().min(1),
  date: z.string().optional(),
});

export function createApp(db: Db): Hono {
  const app = new Hono();

  app.get('/health', (c) => c.json({ ok: true }));

  app.get('/stations', async (c) => {
    const q = c.req.query('q') ?? '';
    return c.json(filterStations(await listStations(db), q));
  });

  // Must be registered before /stations/:code.
  app.get('/stations/nearest', async (c) => {
    const { lat, lng, limit } = parseQuery(nearestQuery, c.req.query());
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

  app.get('/trains/:code', async (c) => {
    const train = await getTrain(db, c.req.param('code').toUpperCase());
    if (!train) throw new ApiError(404, 'TRAIN_NOT_FOUND', 'Train not found');
    return c.json(train);
  });

  app.get('/search', async (c) => {
    const q = parseQuery(searchQuery, c.req.query());
    const date = q.date || vnToday();
    if (!isValidLocalDate(date)) throw new ApiError(400, 'INVALID_DATE', 'date must be a valid YYYY-MM-DD');
    const [from, to] = await Promise.all([resolveStation(db, q.from), resolveStation(db, q.to)]);
    if (!from) throw new ApiError(404, 'STATION_NOT_FOUND', `Station not found: ${q.from}`);
    if (!to) throw new ApiError(404, 'STATION_NOT_FOUND', `Station not found: ${q.to}`);
    if (from.code === to.code) throw new ApiError(400, 'SAME_STATION', 'from and to must differ');
    const trains = await loadTrainsServing(db, from.code, to.code);
    return c.json(searchJourneys(trains, from.code, to.code, date));
  });

  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: { code: err.code, message: err.message } }, err.status);
    }
    console.error(err);
    return c.json({ error: { code: 'INTERNAL', message: 'Internal error' } }, 500);
  });

  return app;
}
