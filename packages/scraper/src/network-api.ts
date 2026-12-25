import { addDays, type LocalDate } from '@vr/core';
import { z } from 'zod';

/**
 * Client for the "train times by date" API of giotaugiave.dsvn.vn. Requests go
 * one at a time with a pause between them. A request that keeps failing throws,
 * so a capture is whole or it does not exist.
 */

const BASE = 'https://giotaugiave.dsvn.vn/api';
const USER_AGENT = 'vr-thesis-timetable-import/1.0';
const PAUSE_MS = 150;
const TRIES = 3;
const TIMEOUT_MS = 15_000;

/** Train groups of the site: 3 has the North–South trains, 2 the regional ones. */
const OPTIONS = [2, 3];
const MA_TUYENS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const CHIEUS = [1, 0];

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:00$/);
const maTauSchema = z.looseObject({ paTau: z.number().int(), macTau: z.string().min(1) });
const gaSchema = z.looseObject({ maGa: z.string().min(1), tenGa: z.string().min(1), km: z.number().min(0) });
const gioTauSchema = z.looseObject({
  tenGa: z.string().min(1),
  km: z.number().min(0),
  ngayDi: z.string().regex(/^\d{4}-\d{2}-\d{2}T00:00:00$/),
  gioDi: time,
  gioDen: time,
});

export type RawMacTau = z.infer<typeof maTauSchema>;
export type RawGa = z.infer<typeof gaSchema>;
export type RawGioTau = z.infer<typeof gioTauSchema>;
export type RawTrainList = { option: number; maTuyen: number; chieu: number; macTaus: RawMacTau[] };
export type RawNetworkTrain = { paTau: number; macTau: string; gas: RawGa[]; gioTaus: RawGioTau[] };
/** What the API answered about one service date, responses verbatim. */
export type RawNetworkDay = {
  date: LocalDate;
  capturedAt: string;
  lists: RawTrainList[];
  trains: RawNetworkTrain[];
};

type Deps = { fetchFn?: typeof fetch; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Captures `count` service dates from `from`. Throws when anything is missing. */
export async function captureNetwork(from: LocalDate, count: number, deps: Deps = {}): Promise<RawNetworkDay[]> {
  const { fetchFn = fetch, sleep = wait, log = () => {} } = deps;

  async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    let failure = '';
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      await sleep(PAUSE_MS * attempt);
      try {
        const res = await fetchFn(`${BASE}${path}`, {
          headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return schema.parse(await res.json());
      } catch (e) {
        failure = (e as Error).message;
      }
    }
    throw new Error(`GET ${path} failed ${TRIES} times: ${failure}`);
  }

  const gasByPaTau = new Map<number, RawGa[]>();
  const days: RawNetworkDay[] = [];
  for (let i = 0; i < count; i++) {
    const date = addDays(from, i);
    const lists: RawTrainList[] = [];
    for (const option of OPTIONS) {
      for (const maTuyen of MA_TUYENS) {
        for (const chieu of CHIEUS) {
          const query = `ngayDi=${date}&maTuyen=${maTuyen}&chieu=${chieu}&option=${option}`;
          lists.push({ option, maTuyen, chieu, macTaus: await get(`/mactaus?${query}`, z.array(maTauSchema)) });
        }
      }
    }
    const macTauByPaTau = new Map(lists.flatMap((l) => l.macTaus).map((t) => [t.paTau, t.macTau]));
    if (macTauByPaTau.size === 0) throw new Error(`no trains are listed for ${date}`);

    const trains: RawNetworkTrain[] = [];
    for (const [paTau, macTau] of macTauByPaTau) {
      const gas = gasByPaTau.get(paTau) ?? (await get(`/mactaus/${paTau}/gas`, z.array(gaSchema).min(2)));
      gasByPaTau.set(paTau, gas);
      const toKm = Math.max(...gas.map((g) => g.km));
      const query = `paTau=${paTau}&fromKm=0&toKm=${toKm}&ngayDi=${date}`;
      trains.push({ paTau, macTau, gas, gioTaus: await get(`/giotaus?${query}`, z.array(gioTauSchema).min(2)) });
    }
    days.push({ date, capturedAt: new Date().toISOString(), lists, trains });
    log(`${date}: ${trains.length} trains`);
  }
  return days;
}
