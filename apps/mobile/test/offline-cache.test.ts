import { describe, expect, it } from 'vitest';
import { cachedDataNote, failedOn, isUnconfirmed, momentLabel, OFFLINE_MAX_AGE_MS, readingTime, shouldPersistQuery, withoutOld } from '../src/lib/offline-cache';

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
    expect(isUnconfirmed({ ...saved, isError: true }, at + 30_000)).toBe(false);
    expect(isUnconfirmed({ ...saved, isFetchedAfterMount: true }, at + 5 * 60_000)).toBe(false);
    expect(isUnconfirmed({ ...saved, data: undefined, isError: true, dataUpdatedAt: 0 }, at)).toBe(false);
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
