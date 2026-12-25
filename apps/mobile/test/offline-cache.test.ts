import { dehydrate, hydrate, QueryCache, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/api';
import { cachedDataNote, failedOn, forgetGone, isGone, isUnconfirmed, momentLabel, OFFLINE_MAX_AGE_MS, readingTime, shouldPersistQuery, withoutOld } from '../src/lib/offline-cache';

const API = 'http://localhost:3000';
const DAY = 24 * 60 * 60 * 1000;
// 2026-12-21 08:05 in Vietnam (UTC+7).
const at = Date.UTC(2026, 11, 21, 1, 5);

describe('shouldPersistQuery', () => {
  it.each([['stations'], ['station'], ['stationTrains'], ['train'], ['search'], ['train-runs'], ['train-live'], ['live'], ['incidents'], ['incident']])(
    'keeps %s',
    (kind) => expect(shouldPersistQuery([API, kind, 'x'])).toBe(true),
  );
  it.each([['clock'], ['network'], ['live-at'], ['session'], ['chat']])('skips %s', (kind) =>
    expect(shouldPersistQuery([API, kind])).toBe(false),
  );
  it('skips keys of another shape', () => {
    expect(shouldPersistQuery(['train'])).toBe(false);
    expect(shouldPersistQuery([42, 'train'])).toBe(false);
  });
});

describe('cachedDataNote', () => {
  it('nothing while the data is fresh', () => {
    expect(cachedDataNote({ hasData: true, isError: false, dataUpdatedAt: at }, at + 1000)).toBeNull();
  });
  it('nothing when there is no data', () => {
    expect(cachedDataNote({ hasData: false, isError: true, dataUpdatedAt: 0 }, at)).toBeNull();
  });
  it('time only when the saved data is from today (VN time)', () => {
    expect(cachedDataNote({ hasData: true, isError: true, dataUpdatedAt: at }, at + 3600_000)).toEqual({ time: '08:05' });
  });
  it('time and date when it is from an earlier day', () => {
    expect(cachedDataNote({ hasData: true, isError: true, dataUpdatedAt: at }, at + DAY)).toEqual({ time: '08:05', date: '21/12' });
  });
});

describe('readingTime', () => {
  const now = at + 10 * 60_000;
  it('is when the data was fetched, not when the screen opened', () => {
    expect(readingTime({ dataUpdatedAt: at, localNow: now, serverNow: now, demo: false })).toBe(at);
  });
  it('is in server time when the phone clock is off', () => {
    expect(readingTime({ dataUpdatedAt: at, localNow: now, serverNow: now + 3000, demo: false })).toBe(at + 3000);
  });
  it('is the demo clock while a demo runs (it jumps, so elapsed time means nothing)', () => {
    expect(readingTime({ dataUpdatedAt: at, localNow: now, serverNow: 5, demo: true })).toBe(5);
  });
});

describe('momentLabel', () => {
  it('has the day only when it is another one', () => {
    expect(momentLabel(at, at + 3600_000)).toBe('08:05');
    expect(momentLabel(at, at + DAY)).toBe('08:05, 21/12');
  });
});

describe('isUnconfirmed', () => {
  const saved = { data: {}, isError: false, isFetchedAfterMount: false, dataUpdatedAt: at };
  it('an old reading until the server answers, and when it does not', () => {
    expect(isUnconfirmed(saved, at + 5 * 60_000)).toBe(true);
    expect(isUnconfirmed({ ...saved, isFetchedAfterMount: true, isError: true }, at + 5 * 60_000)).toBe(true);
  });
  it('not a recent one, one the server has given since, or none', () => {
    expect(isUnconfirmed({ ...saved, isError: true }, at + 30_000, at)).toBe(false);
    expect(isUnconfirmed({ ...saved, isFetchedAfterMount: true }, at + 5 * 60_000, at)).toBe(false);
    expect(isUnconfirmed({ ...saved, data: undefined, isError: true, dataUpdatedAt: 0 }, at)).toBe(false);
  });
  it('a saved one restored under a screen that is already there', async () => {
    const before = new QueryClient();
    before.setQueryData(['k'], 'old', { updatedAt: Date.now() - 60 * 60_000 });
    const client = new QueryClient();
    const observer = new QueryObserver(client, { queryKey: ['k'], queryFn: () => new Promise<string>(() => {}) });
    const stop = observer.subscribe(() => {});
    hydrate(client, dehydrate(before));
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe('old'));
    expect(isUnconfirmed(observer.getCurrentResult(), Date.now())).toBe(true);
    stop();
  });
});

describe('forgetGone', () => {
  const refetched = async (error: Error) => {
    const client = new QueryClient({ queryCache: new QueryCache({ onError: forgetGone }) });
    client.setQueryData(['k'], 'old');
    const observer = new QueryObserver<string>(client, { queryKey: ['k'], queryFn: () => Promise.reject(error), retry: false });
    const stop = observer.subscribe(() => {});
    const { data, isError } = await observer.refetch();
    stop();
    return { data, isError };
  };
  it('drops what the app still has of something the server no longer knows', async () => {
    expect(await refetched(new ApiError(404, 'INCIDENT_NOT_FOUND', 'x'))).toEqual({ data: undefined, isError: true });
  });
  it('keeps it when the server could not be asked', async () => {
    expect(await refetched(new ApiError(0, 'NETWORK', 'x'))).toEqual({ data: 'old', isError: true });
    expect(await refetched(new ApiError(500, 'INTERNAL', 'x'))).toEqual({ data: 'old', isError: true });
  });
  it('takes only a 404 for gone', () => {
    expect([new ApiError(404, 'X', 'x'), new Error('x'), null].map(isGone)).toEqual([true, false, false]);
  });
});

describe('withoutOld', () => {
  it('drops each answer by its own age', () => {
    const q = (dataUpdatedAt: number) => ({ state: { dataUpdatedAt } });
    expect(withoutOld([q(at), q(at + DAY)], at + OFFLINE_MAX_AGE_MS + 1)).toEqual([q(at + DAY)]);
  });
});

describe('failedOn', () => {
  it('picks failed queries of this server only', () => {
    expect(failedOn(API, { queryKey: [API, 'train', 'SE1'], state: { status: 'error' } })).toBe(true);
    expect(failedOn(API, { queryKey: [API, 'train', 'SE1'], state: { status: 'success' } })).toBe(false);
    expect(failedOn(API, { queryKey: ['http://other', 'train', 'SE1'], state: { status: 'error' } })).toBe(false);
  });
});
