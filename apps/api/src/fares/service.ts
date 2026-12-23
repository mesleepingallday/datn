import { addDays, groupFares, vnToday, type FaresDto, type FareTrainDto, type LocalDate } from '@vr/core';
import { ApiError } from '../http';
import type { FareSource } from './source';

export type FaresService = { fares(from: string, to: string, date: LocalDate): Promise<FaresDto> };

const MAX_DAYS_AHEAD = 180;
const MAX_CALLS = 2;
const MAX_WAITING = 60;
const KEEP_MS = 6 * 60 * 60_000;
/** A missing train is worth asking again soon. */
const KEEP_PARTIAL_MS = 5 * 60_000;
const MAX_RESULTS = 200;

/** Runs at most MAX_CALLS tasks at once, so that we stay a light caller of the source. */
function createGate() {
  let open = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (open < MAX_CALLS) open++;
    else if (waiting.length >= MAX_WAITING) throw new ApiError(503, 'FARES_BUSY', 'Too many fare requests, try again shortly');
    else await new Promise<void>((resolve) => waiting.push(resolve)); // woken with a slot already counted
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else open--;
    }
  };
}

/** `now` is real time: the source sells by the real calendar, not the demo clock. */
export function createFaresService({ source, now }: { source: FareSource; now: () => Date }): FaresService {
  const call = createGate();
  const results = new Map<string, { dto: FaresDto; until: number }>();
  const loading = new Map<string, Promise<FaresDto>>();

  const answer = (from: string, to: string, date: LocalDate, trains: FareTrainDto[]): FaresDto => ({
    from,
    to,
    date,
    source: 'k.vnticketonline.vn',
    fetchedAt: now().toISOString(),
    trains,
  });

  async function load(from: string, to: string, date: LocalDate): Promise<FaresDto> {
    const list = await call(() => source.trains(date, from, to));
    const trains = await Promise.all(
      list.map(async ({ id, ...train }): Promise<FareTrainDto> => {
        try {
          return { ...train, classes: groupFares(await call(() => source.fares(id, from))) };
        } catch (err) {
          if (err instanceof ApiError) throw err; // busy: not this train's fault
          console.warn(`Fares of ${train.trainCode} not loaded: ${err}`);
          return { ...train, classes: null };
        }
      }),
    );
    return answer(from, to, date, trains);
  }

  function keep(key: string, dto: FaresDto): void {
    const ms = dto.trains.some((t) => t.classes === null) ? KEEP_PARTIAL_MS : KEEP_MS;
    results.delete(key); // a reloaded result counts as new
    results.set(key, { dto, until: now().getTime() + ms });
    if (results.size > MAX_RESULTS) results.delete(results.keys().next().value!);
  }

  return {
    async fares(from, to, date) {
      const today = vnToday(now());
      if (date < today || date > addDays(today, MAX_DAYS_AHEAD)) return answer(from, to, date, []);
      const key = `${from} ${to} ${date}`;
      const kept = results.get(key);
      if (kept && now().getTime() < kept.until) return kept.dto;
      let pending = loading.get(key);
      if (!pending) {
        pending = load(from, to, date)
          .then((dto) => {
            keep(key, dto);
            return dto;
          })
          .finally(() => loading.delete(key));
        loading.set(key, pending);
      }
      return pending;
    },
  };
}
