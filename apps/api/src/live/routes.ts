import { isValidLocalDate } from '@vr/core';
import type { Hono } from 'hono';
import { streamSSE, type SSEMessage } from 'hono/streaming';
import { z } from 'zod';
import { ApiError, parseQuery, unwrap } from '../http';
import type { BusEvent, LiveBus } from './bus';
import type { LiveService } from './service';

export type LiveRouteDeps = {
  live: LiveService;
  now: () => Date;
  bus: LiveBus;
  /** Real-time interval between `heartbeat` events on `/live/stream`. */
  heartbeatMs: number;
};

/** `/notices` never looks back further than this. */
export const NOTICES_WINDOW_MS = 24 * 60 * 60 * 1000;

const instantParam = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

const liveQuery = z.object({ at: instantParam.optional() });

const trainLiveQuery = z.object({
  date: z.string().refine(isValidLocalDate, 'must be a valid YYYY-MM-DD').optional(),
});

const incidentsQuery = z.object({
  active: z.enum(['1', 'true', '0', 'false']).optional(),
});

const noticesQuery = z.object({
  since: instantParam,
});

function frameOf(event: BusEvent): SSEMessage {
  return event.type === 'notice'
    ? { event: 'notice', id: event.notice.id, data: JSON.stringify(event.notice) }
    : { event: 'clock', data: JSON.stringify(event.clock) };
}

export function registerLiveRoutes(app: Hono, deps: LiveRouteDeps): void {
  const { live, now, bus, heartbeatMs } = deps;

  app.get('/clock', async (c) => c.json(await live.clock()));

  app.get('/live', async (c) => {
    const { at } = parseQuery(liveQuery, c.req.query());
    return c.json(unwrap(await live.snapshot(at)));
  });

  app.get('/trains/:code/runs', async (c) => c.json(unwrap(await live.trainRuns(c.req.param('code')))));

  app.get('/trains/:code/live', async (c) => {
    const { date } = parseQuery(trainLiveQuery, c.req.query());
    return c.json(unwrap(await live.trainLive(c.req.param('code'), date)));
  });

  app.get('/incidents', async (c) => {
    const { active } = parseQuery(incidentsQuery, c.req.query());
    return c.json(await live.incidents(active === '1' || active === 'true'));
  });

  app.get('/incidents/:id', async (c) => c.json(unwrap(await live.incident(c.req.param('id')))));

  app.get('/notices', async (c) => {
    const { since } = parseQuery(noticesQuery, c.req.query());
    const until = now();
    const from = new Date(Math.max(since.getTime(), until.getTime() - NOTICES_WINDOW_MS));
    return c.json(await live.notices(from, until));
  });

  /**
   * SSE: `clock` first, then every bus event (`notice` with the notice id as
   * SSE id, `clock`), and a `heartbeat` every `heartbeatMs`. The callback loops
   * until the client aborts, a write fails or the bus closes (shutdown).
   */
  app.get('/live/stream', (c) => {
    if (bus.signal.aborted) throw new ApiError(503, 'SHUTTING_DOWN', 'The server is shutting down');
    return streamSSE(c, async (stream) => {
      const queue: BusEvent[] = [];
      let wake: (() => void) | null = null;
      const ring = () => {
        const w = wake;
        wake = null;
        w?.();
      };
      let open = true;
      const unsubscribe = bus.subscribe((event) => {
        queue.push(event);
        ring();
      });
      const end = () => {
        open = false;
        unsubscribe();
        ring();
      };
      stream.onAbort(end);
      bus.signal.addEventListener('abort', end);
      const sleep = (ms: number) =>
        new Promise<void>((resolve) => {
          const timer = setTimeout(done, ms);
          function done() {
            clearTimeout(timer);
            wake = null;
            resolve();
          }
          wake = done;
        });
      // Hono swallows write errors; a failed write leaves the stream aborted or closed.
      const write = async (message: SSEMessage) => {
        await stream.writeSSE(message);
        if (stream.aborted || stream.closed) end();
      };

      try {
        await write({ event: 'clock', data: JSON.stringify(await live.clock()) });
        let beatAt = Date.now() + heartbeatMs;
        while (open) {
          const event = queue.shift();
          if (event) await write(frameOf(event));
          else if (Date.now() >= beatAt) {
            const { now: at, speed, epoch } = await live.clock();
            await write({ event: 'heartbeat', data: JSON.stringify({ now: at, speed, epoch }) });
            beatAt = Date.now() + heartbeatMs;
          } else await sleep(beatAt - Date.now());
        }
      } finally {
        end();
        bus.signal.removeEventListener('abort', end);
      }
    });
  });
}
