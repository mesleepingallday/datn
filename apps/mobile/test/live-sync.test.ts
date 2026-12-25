import type { NoticeDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { mergeLateStore, parseFollowsStore, serializeFollowsStore, type Follow } from '../src/lib/follows';
import {
  advanceCursor,
  clockSample,
  epochStep,
  freshNotices,
  serverNowMs,
  syncCursor,
  watchdogExpired,
  WATCHDOG_MS,
} from '../src/lib/live-sync';

const n = (id: string, at: string) => ({ id, at }) as NoticeDto;

describe('watchdog', () => {
  it('expires only after 30 s without an event', () => {
    expect(WATCHDOG_MS).toBe(30_000);
    expect(watchdogExpired(1000, 31_000)).toBe(false);
    expect(watchdogExpired(1000, 31_001)).toBe(true);
    expect(watchdogExpired(0, 5000, 4000)).toBe(true);
  });
});

describe('server clock', () => {
  it('extrapolates server time from a sample at the demo speed', () => {
    const s = clockSample('2026-12-11T05:00:00.000Z', 60, 1000);
    expect(s).not.toBeNull();
    const base = Date.parse('2026-12-11T05:00:00.000Z');
    expect(serverNowMs(s!, 1000)).toBe(base);
    expect(serverNowMs(s!, 2000)).toBe(base + 60_000);
    expect(serverNowMs(clockSample('2026-12-11T05:00:00.000Z', 1, 0)!, 500)).toBe(base + 500);
  });
  it('stands still with a frozen clock', () => {
    const s = clockSample('2026-12-11T05:00:00.000Z', 0, 1000)!;
    expect(serverNowMs(s, 60_000)).toBe(Date.parse('2026-12-11T05:00:00.000Z'));
  });
  it('rejects bad input', () => {
    expect(clockSample('nope', 1, 0)).toBeNull();
    expect(clockSample('2026-12-11T05:00:00.000Z', Number.NaN, 0)?.speed).toBe(1);
    expect(clockSample('2026-12-11T05:00:00.000Z', -2, 0)?.speed).toBe(1);
  });
});

describe('notice cursor', () => {
  const now = '2026-12-11T05:00:00.000Z';
  it('starts at server now when there is none', () => {
    expect(syncCursor(null, 'e1', now)).toEqual({
      cursor: { since: now, epoch: 'e1' },
      epochChanged: false,
    });
  });
  it('keeps a cursor of the same epoch', () => {
    const c = { since: '2026-12-11T04:00:00.000Z', epoch: 'e1' };
    expect(syncCursor(c, 'e1', now)).toEqual({
      cursor: c,
      epochChanged: false,
    });
  });
  it('resets on an epoch change', () => {
    const c = { since: '2026-12-11T09:00:00.000Z', epoch: 'e1' };
    expect(syncCursor(c, 'e2', now)).toEqual({
      cursor: { since: now, epoch: 'e2' },
      epochChanged: true,
    });
  });
  it('only moves forward', () => {
    const c = { since: now, epoch: 'e1' };
    expect(advanceCursor(c, '2026-12-11T06:00:00.000Z').since).toBe('2026-12-11T06:00:00.000Z');
    expect(advanceCursor(c, '2026-12-11T04:00:00.000Z')).toBe(c);
    expect(advanceCursor(c, 'junk')).toBe(c);
  });
});

describe('freshNotices', () => {
  it('drops seen and duplicate ids, oldest first', () => {
    const seen = new Set(['a']);
    const out = freshNotices(seen, [
      n('c', '2026-12-11T05:02:00Z'),
      n('a', 'x'),
      n('b', '2026-12-11T05:01:00Z'),
      n('c', 'y'),
    ]);
    expect(out.map((x) => x.id)).toEqual(['b', 'c']);
  });
});

describe('follows store', () => {
  const f: Follow = {
    trainCode: 'SE3',
    serviceDate: '2026-12-10',
    addedAt: 'a',
  };
  it('round-trips follows and cursor', () => {
    const store = {
      follows: [f],
      cursor: { since: '2026-12-11T05:00:00.000Z', epoch: 'e1' },
    };
    expect(parseFollowsStore(serializeFollowsStore(store))).toEqual(store);
  });
  it('reads a bare follows array and survives garbage', () => {
    expect(parseFollowsStore(JSON.stringify([f]))).toEqual({
      follows: [f],
      cursor: null,
    });
    expect(parseFollowsStore(null)).toEqual({ follows: [], cursor: null });
    expect(parseFollowsStore('{bad')).toEqual({ follows: [], cursor: null });
    expect(parseFollowsStore(JSON.stringify({ follows: 3, cursor: { since: 1 } }))).toEqual({
      follows: [],
      cursor: null,
    });
  });
});

describe('mergeLateStore', () => {
  const f = (code: string): Follow => ({ trainCode: code, serviceDate: '2026-12-10', addedAt: 'a' });
  const c = (since: string) => ({ since, epoch: 'e1' });
  it('keeps stored follows when nothing happened meanwhile', () => {
    const stored = { follows: [f('SE1')], cursor: c('s') };
    expect(mergeLateStore(stored, { follows: [], cursor: null })).toEqual(stored);
  });
  it('adds follows and prefers the cursor set meanwhile', () => {
    const out = mergeLateStore({ follows: [f('SE1')], cursor: c('old') }, { follows: [f('SE3')], cursor: c('new') });
    expect(out.follows.map((x) => x.trainCode)).toEqual(['SE1', 'SE3']);
    expect(out.cursor?.since).toBe('new');
  });
});

describe('epochStep', () => {
  const now = '2026-12-22T06:00:00.000Z';
  const cursor = { since: '2026-12-22T05:00:00.000Z', epoch: 'hai-van-1' };
  it('does nothing when the reading has no epoch', () => {
    expect(epochStep(undefined, 'hai-van-1', cursor, now)).toBeNull();
  });
  it('is not a change while the scenario stays the same', () => {
    expect(epochStep('hai-van-1', 'hai-van-1', cursor, now)).toEqual({ cursor, changed: false });
  });
  it('counts a demo reset (an empty epoch) as a change', () => {
    expect(epochStep('', 'hai-van-1', cursor, now)).toEqual({ cursor: { since: now, epoch: '' }, changed: true });
  });
  it('sees a reset that happened while the app was closed', () => {
    expect(epochStep('', null, cursor, now)?.changed).toBe(true);
  });
  it('is not a change on the very first reading', () => {
    expect(epochStep('', null, null, now)).toEqual({ cursor: { since: now, epoch: '' }, changed: false });
  });
  it('a cursor with an empty epoch survives a restart', () => {
    const c = { since: now, epoch: '' };
    expect(parseFollowsStore(serializeFollowsStore({ follows: [], cursor: c })).cursor).toEqual(c);
  });
});
