import { describe, expect, it } from 'vitest';
import { liveStateOf, staleFromMs, STALE_MS } from '../../src/lib/map/live-state';

const polled = { receivedMs: 100_000, shownSinceMs: 0, failedMs: 0 };

describe('staleFromMs', () => {
  it('is a few polls after the last answer', () => {
    expect(staleFromMs(polled)).toBe(100_000 + STALE_MS);
    expect(staleFromMs({ ...polled, failedMs: 110_000 })).toBe(100_000 + STALE_MS);
  });
  it('gives the answer asked for on a return its time', () => {
    expect(staleFromMs({ ...polled, shownSinceMs: 300_000 })).toBe(300_000 + STALE_MS);
    // A failure from before the tab was left says nothing about now.
    expect(staleFromMs({ ...polled, shownSinceMs: 300_000, failedMs: 120_000 })).toBe(300_000 + STALE_MS);
  });
  it('gives it only a moment when the last answer is from long ago, as a saved one can be', () => {
    expect(staleFromMs({ ...polled, shownSinceMs: 100_000 + 3_600_000 })).toBe(3_703_000);
  });
  it('waits no longer once that one has failed', () => {
    expect(staleFromMs({ ...polled, shownSinceMs: 300_000, failedMs: 307_000 })).toBe(100_000 + STALE_MS);
  });
});

describe('liveStateOf', () => {
  it('has no trains until the first answer', () => {
    expect(liveStateOf({ ...polled, hasData: false, isError: false }, 0)).toBe('loading');
    expect(liveStateOf({ ...polled, hasData: false, isError: true }, 0)).toBe('failed');
  });
  it('is stale when no answer has come for a while, and ready again with the next', () => {
    const p = { ...polled, hasData: true, isError: true };
    expect(liveStateOf(p, 129_999)).toBe('ready');
    expect(liveStateOf(p, 130_000)).toBe('stale');
    expect(liveStateOf({ ...p, receivedMs: 131_000 }, 131_000)).toBe('ready');
  });
});
