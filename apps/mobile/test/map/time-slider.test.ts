import { describe, expect, it } from 'vitest';
import {
  canAsk,
  isForecast,
  keyMove,
  momentAt,
  hasCome,
  momentText,
  RANGE_MS,
  shareOf,
  STEP_MS,
  stepBy,
  travelPhase,
} from '../../src/lib/map/time-slider';

const MIN = 60_000;
/** 14:02 in Vietnam. */
const now = new Date('2026-12-24T07:02:00Z');
const text = (d: Date | null) => d && momentText(d);

describe('momentAt', () => {
  it('has now in the middle and the ends 12 h away, on whole 5 minutes inside the range', () => {
    expect(momentAt(0.5, now)).toBeNull();
    expect(text(momentAt(0, now))).toBe('02:05, 24/12');
    expect(text(momentAt(1, now))).toBe('02:00, 25/12');
  });
  it('keeps a finger beyond the ends inside', () => {
    expect(momentAt(-3, now)).toEqual(momentAt(0, now));
    expect(momentAt(7, now)).toEqual(momentAt(1, now));
  });
  it('gives whole 5 minutes of the clock', () => {
    for (let share = 0; share <= 1; share += 0.013) {
      const at = momentAt(share, now);
      if (at) expect(at.getTime() % STEP_MS).toBe(0);
    }
  });
  it('is now within half a step of now', () => {
    // Half-way between two steps too.
    expect(momentAt(0.5, new Date('2026-12-24T07:02:30Z'))).toBeNull();
    expect(momentAt(0.5 + (2 * MIN) / (2 * RANGE_MS), now)).toBeNull();
    expect(text(momentAt(0.5 + (4 * MIN) / (2 * RANGE_MS), now))).toBe('14:05, 24/12');
  });
  it('goes over midnight in Vietnam, whatever day it is in UTC or on the device', () => {
    expect(text(momentAt(0.5 + (10 * 60 * MIN) / (2 * RANGE_MS), now))).toBe('00:00, 25/12');
    const early = new Date('2026-12-24T18:30:00Z');
    expect(text(momentAt(0.5 - (2 * 60 * MIN) / (2 * RANGE_MS), early))).toBe('23:30, 24/12');
  });
  it('counts from a demo clock on another day', () => {
    const demo = new Date('2026-10-02T01:00:00Z');
    expect(text(momentAt(1, demo))).toBe('20:00, 02/10');
  });
});

describe('shareOf', () => {
  it('is where momentAt was asked, to a step', () => {
    for (const share of [0, 0.2, 0.7, 1]) expect(shareOf(momentAt(share, now), now)).toBeCloseTo(share, 2);
    expect(shareOf(null, now)).toBe(0.5);
  });
  it('stays on the track when the clock has moved on', () => {
    expect(shareOf(momentAt(0, now), new Date(now.getTime() + 60 * MIN))).toBe(0);
  });
});

describe('stepBy', () => {
  it('goes 5 minutes or an hour, from now to the next whole 5 minutes', () => {
    expect(text(stepBy(null, STEP_MS, now))).toBe('14:05, 24/12');
    expect(text(stepBy(null, -STEP_MS, now))).toBe('13:55, 24/12');
    expect(text(stepBy(new Date('2026-12-24T12:05:00Z'), 60 * MIN, now))).toBe('20:05, 24/12');
  });
  it('gets past now both ways', () => {
    const later = stepBy(null, STEP_MS, now);
    const back = stepBy(later, -STEP_MS, now);
    expect(back).toBeNull();
    expect(stepBy(back, -STEP_MS, now)!.getTime()).toBeLessThan(now.getTime());
    let at: Date | null = momentAt(0.45, now);
    for (let i = 0; i < 40; i++) at = stepBy(at, STEP_MS, now);
    expect(at!.getTime()).toBeGreaterThan(now.getTime());
  });
  it('stops at the ends', () => {
    const end = momentAt(1, now);
    expect(stepBy(end, 60 * MIN, now)).toEqual(end);
    const start = momentAt(0, now);
    expect(stepBy(start, -STEP_MS, now)).toEqual(start);
  });
  it('does not go forward on a step back once the clock has left the start behind', () => {
    const start = momentAt(0, now);
    const later = new Date(now.getTime() + 60 * MIN);
    expect(stepBy(start, -STEP_MS, later)).toEqual(start);
    expect(stepBy(start, STEP_MS, later)).toEqual(momentAt(0, later));
  });
});

describe('keyMove', () => {
  it('knows the arrows, the page keys and Home', () => {
    expect(['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'PageDown', 'PageUp'].map(keyMove)).toEqual(
      [-5, -5, 5, 5, -60, 60].map((m) => m * MIN),
    );
    expect(keyMove('Home')).toBe('now');
    expect(keyMove('Tab')).toBeNull();
  });
});

describe('canAsk', () => {
  it('is false before the server would refuse, and after the clock has gone to another day', () => {
    const start = momentAt(0, now)!;
    expect(canAsk(start, now)).toBe(true);
    expect(canAsk(start, new Date(now.getTime() + 11 * 60 * MIN))).toBe(true);
    expect(canAsk(start, new Date(now.getTime() + 12 * 60 * MIN))).toBe(false);
    expect(canAsk(start, new Date('2026-10-02T01:00:00Z'))).toBe(false);
  });
});

describe('travelPhase', () => {
  const p = { at: now, asked: now, hasData: false, isError: false };
  it('is now without a time, and loading until the answer for this very time', () => {
    expect(travelPhase({ ...p, at: null, asked: null })).toBe('now');
    expect(travelPhase({ ...p, asked: null, hasData: true })).toBe('loading');
    expect(travelPhase(p)).toBe('loading');
    expect(travelPhase({ ...p, isError: true })).toBe('failed');
    expect(travelPhase({ ...p, hasData: true })).toBe('ready');
    // It was there, and asking again failed: what is shown may be out of date.
    expect(travelPhase({ ...p, hasData: true, isError: true })).toBe('failed');
  });
});

describe('hasCome', () => {
  const snapshot = { now: now.toISOString(), at: '2026-12-24T07:05:00Z' };
  it('is true once the clock reaches a moment that was a forecast', () => {
    expect(hasCome(snapshot, new Date('2026-12-24T07:04:59Z'))).toBe(false);
    expect(hasCome(snapshot, new Date('2026-12-24T07:05:00Z'))).toBe(true);
  });
  it('is false for a moment that was already past when it was asked for', () => {
    expect(hasCome({ ...snapshot, at: '2026-12-24T06:00:00Z' }, new Date('2026-12-24T08:00:00Z'))).toBe(false);
  });
});

describe('isForecast', () => {
  const iso = now.toISOString();
  it('is true only for a moment after the server clock', () => {
    expect(isForecast({ now: iso, at: '2026-12-24T07:05:00Z' })).toBe(true);
    expect(isForecast({ now: iso, at: iso })).toBe(false);
    expect(isForecast({ now: iso, at: '2026-12-24T06:05:00Z' })).toBe(false);
    expect(isForecast({ now: iso } as { now: string; at: string })).toBe(false);
  });
});
