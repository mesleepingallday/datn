import type { LiveSnapshotDto, NetworkLineDto, RunSummaryDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { corrections, isStale, keepIfSame, moveBack, nextTick, placeTrains, readAt } from '../../src/lib/map/positions';

const T0 = '2026-12-23T01:00:00.000Z';
const after = (min: number) => new Date(Date.parse(T0) + min * 60_000);
const lineOf = (id: string, track: [number, number, number][]) => ({ id, track, stations: [] }) as unknown as NetworkLineDto;
// 100 km over 10 degrees of latitude: 0.1 degree a km.
const lines = new Map([
  ['BN', lineOf('BN', [[100, 20, 0], [110, 10, 100]])],
  ['HP', lineOf('HP', [[106, 21, 0], [107, 21, 100]])],
]);
const run = (p: Partial<RunSummaryDto>) =>
  ({ trainCode: 'SE1', serviceDate: '2026-12-23', lineId: 'BN', km: 10, lat: 19, lng: 101, motion: null, ...p }) as RunSummaryDto;
const snap = (runs: RunSummaryDto[], p: Partial<LiveSnapshotDto> = {}): LiveSnapshotDto => ({ now: T0, at: T0, demo: false, runs, incidents: [], ...p });

describe('placeTrains', () => {
  it('moves a southbound train evenly along its track', () => {
    const r = run({ motion: { toKm: 50, toAt: after(40).toISOString() } });
    const [p] = placeTrains(snap([r]), lines, after(10));
    expect(p).toMatchObject({ key: 'SE1@2026-12-23', run: r });
    expect(p!.km).toBeCloseTo(20);
    expect([p!.lat, p!.lng]).toEqual([expect.closeTo(18), expect.closeTo(102)]);
  });
  it('moves a northbound train the other way, and holds it at its target', () => {
    const s = snap([run({ trainCode: 'SE2', km: 50, lat: 15, lng: 105, motion: { toKm: 10, toAt: after(40).toISOString() } })]);
    const at = (min: number) => placeTrains(s, lines, after(min))[0]!;
    expect(at(10).km).toBeCloseTo(40);
    expect([at(10).lat, at(10).lng]).toEqual([expect.closeTo(16), expect.closeTo(104)]);
    expect(at(60)).toMatchObject({ km: 10, lat: 19, lng: 101 });
  });
  it('uses the track of the run’s own line', () => {
    const [p] = placeTrains(snap([run({ lineId: 'HP', km: 0, motion: { toKm: 100, toAt: after(100).toISOString() } })]), lines, after(50));
    expect([p!.lat, p!.lng]).toEqual([expect.closeTo(21), expect.closeTo(106.5)]);
  });
  it('counts from the moment shown, not from the moment of the answer', () => {
    const s = snap([run({ motion: { toKm: 50, toAt: after(40).toISOString() } })], { now: after(-300).toISOString() });
    expect(placeTrains(s, lines, after(20))[0]!.km).toBeCloseTo(30);
  });
  it('leaves a train where the server put it without motion, line or track', () => {
    const moving = { toKm: 50, toAt: after(40).toISOString() };
    const old = run({ lat: 1, lng: 2 }) as Partial<RunSummaryDto>;
    delete old.lineId;
    delete old.motion;
    const runs = [old as RunSummaryDto, run({ lineId: 'XX', lat: 1, lng: 2, motion: moving }), run({ lineId: 'E', lat: 1, lng: 2, motion: moving })];
    const { at: _, ...oldSnap } = snap(runs);
    const placed = placeTrains(oldSnap as LiveSnapshotDto, new Map([...lines, ['E', lineOf('E', [])]]), after(10));
    expect(placed.map((p) => [p.km, p.lat, p.lng])).toEqual([[10, 1, 2], [10, 1, 2], [10, 1, 2]]);
  });
});

describe('readAt', () => {
  it('is `at`, or `now` from an old server', () => {
    expect(readAt(snap([], { at: after(5).toISOString() }))).toEqual(after(5));
    const { at: _, ...old } = snap([]);
    expect(readAt(old as LiveSnapshotDto)).toEqual(after(0));
  });
});

describe('a corrected position', () => {
  const placed = (km: number, code = 'SE1', lineId = 'BN') => placeTrains(snap([run({ km, trainCode: code, lineId, motion: { toKm: 100, toAt: after(999).toISOString() } })]), lines, after(0))[0]!;
  it('is worked off when under 3 km, in both directions; more is a jump, next to nothing is nothing', () => {
    const shown = [placed(10, 'A'), placed(12, 'B'), placed(20, 'C'), placed(30, 'D')];
    const next = [placed(12.9, 'A'), placed(10, 'B'), placed(23, 'C'), placed(30.01, 'D'), placed(5, 'NEW')];
    const off = corrections(shown, next, lines);
    expect([...off.keys()]).toEqual(['A@2026-12-23', 'B@2026-12-23']);
    expect([...off.values()]).toEqual([expect.closeTo(-2.9), expect.closeTo(2)]);
  });
  it('is not worked off for a train of a line the app does not have', () => {
    expect(corrections([placed(10, 'A', 'XX')], [placed(11, 'A', 'XX')], lines).size).toBe(0);
  });
  it('starts where the dot was, stays on the track, and leaves the others alone', () => {
    const next = [placed(12), placed(50, 'SE2')];
    const off = corrections([placed(10)], next, lines);
    expect(moveBack(next, off, 1, lines)[0]).toMatchObject({ km: 10, lat: expect.closeTo(19), lng: expect.closeTo(101) });
    expect(moveBack(next, off, 0.5, lines)[0]).toMatchObject({ km: 11, lat: expect.closeTo(18.9), lng: expect.closeTo(101.1) });
    expect(moveBack(next, off, 0.5, lines)[1]).toBe(next[1]);
  });
});

describe('keepIfSame', () => {
  it('keeps the list when no train moved, as with a frozen clock', () => {
    const s = snap([run({ motion: { toKm: 50, toAt: after(40).toISOString() } })]);
    const a = placeTrains(s, lines, after(1));
    expect(keepIfSame(a, placeTrains(s, lines, after(1)))).toBe(a);
    const b = placeTrains(s, lines, after(2));
    expect(keepIfSame(a, b)).toBe(b);
    expect(keepIfSame(a, [])).toEqual([]);
    // The same place with news of the run, such as a delay.
    const c = placeTrains(snap([run({ ...s.runs[0], delayMin: 5 })]), lines, after(1));
    expect(keepIfSame(a, c)).toBe(c);
  });
});

describe('nextTick', () => {
  const RECEIVED = 5_000_000;
  const T = Date.parse(T0);
  const tick = (p: Partial<Parameters<typeof nextTick>[0]>) =>
    nextTick({ snapshot: snap([]), receivedMs: RECEIVED, isNew: false, clock: { serverMs: T + 4000, speed: 1 }, localMs: RECEIVED + 4000, glideFromMs: null, ...p });

  it('is the server’s clock, once a second', () => {
    expect(tick({})).toEqual({ at: new Date(T + 4000), share: 0, delayMs: 1000 });
  });
  it('glides for a second in small steps', () => {
    const g = (ms: number) => tick({ glideFromMs: RECEIVED + 4000 - ms });
    expect(g(0)).toMatchObject({ share: 1, delayMs: 100 });
    expect(g(750)).toMatchObject({ share: 0.25, delayMs: 100 });
    expect(g(1200)).toMatchObject({ share: 0, delayMs: 1000 });
  });
  it('holds the trains when the clock steps, either way, until a new snapshot', () => {
    expect(tick({ clock: { serverMs: T + 600_000, speed: 1 } }).at).toBeNull();
    expect(tick({ clock: { serverMs: T - 600_000, speed: 1 } }).at).toBeNull();
    expect(tick({ clock: { serverMs: T + 600_000, speed: 0 } }).at).toBeNull();
  });
  it('goes on with a fast or a frozen clock, and with a slow answer', () => {
    expect(tick({ clock: { serverMs: T + 240_000, speed: 60 } }).at).toEqual(new Date(T + 240_000));
    expect(tick({ clock: { serverMs: T, speed: 0 } }).at).toEqual(new Date(T));
    expect(tick({ clock: { serverMs: T + 7000, speed: 1 } }).at).toEqual(new Date(T + 7000));
    expect(tick({ localMs: RECEIVED + 3_600_000, clock: { serverMs: T + 3_600_000, speed: 1 } }).at).toEqual(new Date(T + 3_600_000));
  });
  it('shows a new snapshot as it was read when the clock is unknown or has not caught up with it', () => {
    const at = after(-30).toISOString();
    expect(tick({ clock: null, snapshot: snap([], { at }) }).at).toEqual(after(-30));
    expect(tick({ isNew: true, clock: { serverMs: T - 600_000, speed: 1 } }).at).toEqual(after(0));
  });
});

describe('isStale', () => {
  it('is an answer older than one poll when the tab is shown again', () => {
    expect(isStale(100_000, 111_000, 10_000)).toBe(true);
    expect(isStale(105_000, 111_000, 10_000)).toBe(false);
    // The answer that came after.
    expect(isStale(112_000, 111_000, 10_000)).toBe(false);
  });
});
