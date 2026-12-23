import type { Db } from '@vr/db';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createFaresService } from '../src/fares/service';
import { createFareSource } from '../src/fares/source';
import { ApiError } from '../src/http';
import { fakeFetch, fixture } from './fares-fixtures';
import { liveDb, vn } from './live-fixtures';

let db: Db;
beforeAll(async () => {
  db = await liveDb();
}, 30_000);
afterEach(() => vi.restoreAllMocks());

const get = async (app: ReturnType<typeof createApp>, path: string) => {
  const res = await app.request(path);
  return { status: res.status, body: (await res.json()) as any };
};

const fetchText = () =>
  fakeFetch((url) => (url.pathname.endsWith('LoadDmTau') ? fixture('tau-2027-01-15-HUE-SGO') : fixture('one-50764')));
const withFares = (f = fetchText()) =>
  createApp(db, { fares: createFaresService({ source: createFareSource(f), now: () => vn('2027-01-10 09:00') }) });

describe('GET /fares', () => {
  it('upper-cases the station codes and answers the trains of the boarding date', async () => {
    const f = fetchText();
    const { status, body } = await get(withFares(f), '/fares?from=hue&to=sgo&date=2027-01-15');
    expect(status).toBe(200);
    expect(body).toMatchObject({ from: 'HUE', to: 'SGO', date: '2027-01-15', source: 'k.vnticketonline.vn' });
    expect(body.trains).toHaveLength(5);
    expect(body.trains[0]).toMatchObject({ trainCode: 'SE9', serviceDate: '2027-01-14', departLocal: '2027-01-15 03:12' });
    expect(f.calls[0]!.url.searchParams.get('maGaDi')).toBe('HUE');
  });

  it('refuses a bad query before calling the source', async () => {
    const f = fetchText();
    const app = withFares(f);
    const cases: [string, number, string][] = [
      ['?from=HUE&to=SGO', 400, 'INVALID_QUERY'],
      ['?from=HUE&to=SGO&date=2027-02-30', 400, 'INVALID_QUERY'],
      ['?to=SGO&date=2027-01-15', 400, 'INVALID_QUERY'],
      ['?from=XXX&to=SGO&date=2027-01-15', 404, 'STATION_NOT_FOUND'],
      ['?from=HUE&to=XXX&date=2027-01-15', 404, 'STATION_NOT_FOUND'],
      ['?from=HUE&to=hue&date=2027-01-15', 400, 'SAME_STATION'],
    ];
    for (const [query, status, code] of cases) {
      const r = await get(app, `/fares${query}`);
      expect([r.status, r.body.error.code], query).toEqual([status, code]);
    }
    expect(f.calls).toEqual([]);
  });

  it('is off without a service', async () => {
    const r = await get(createApp(db), '/fares?from=HUE&to=SGO&date=2027-01-15');
    expect([r.status, r.body.error.code]).toEqual([503, 'FARES_OFF']);
  });

  it('passes on a busy service', async () => {
    const fares = {
      fares: async () => {
        throw new ApiError(503, 'FARES_BUSY', 'Too many fare requests, try again shortly');
      },
    };
    const r = await get(createApp(db, { fares }), '/fares?from=HUE&to=SGO&date=2027-01-15');
    expect([r.status, r.body.error.code]).toEqual([503, 'FARES_BUSY']);
  });

  it('answers 502 when the source fails, logging the reason without sending it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = withFares(
      fakeFetch(() => {
        throw new Error('secret reason');
      }),
    );
    const r = await get(app, '/fares?from=HUE&to=SGO&date=2027-01-15');
    expect([r.status, r.body.error.code]).toEqual([502, 'FARES_UNAVAILABLE']);
    expect(JSON.stringify(r.body)).not.toContain('secret reason');
    expect(String(log.mock.calls[0])).toContain('secret reason');
  });
});
