import { createDb, migrate } from '@vr/db';
import { describe, expect, it } from 'vitest';
import { DemoClock, loadClock, saveClock } from '../src/clock';

const T = (iso: string) => new Date(iso);

describe('DemoClock', () => {
  it('runs on real time until set', () => {
    let real = T('2026-12-11T01:00:00Z');
    const clock = new DemoClock(null, () => real);
    expect(clock.demo).toBe(false);
    expect(clock.now()).toEqual(real);
    real = T('2026-12-11T01:05:00Z');
    expect(clock.now()).toEqual(real);
  });

  it('runs from the demo anchor at its speed', () => {
    let real = T('2026-12-11T01:00:00Z');
    const clock = new DemoClock(null, () => real);
    clock.set(T('2026-12-12T03:00:00Z'), 10);
    expect(clock.demo).toBe(true);
    expect(clock.speed).toBe(10);
    real = T('2026-12-11T01:01:00Z');
    expect(clock.now()).toEqual(T('2026-12-12T03:10:00Z'));
    clock.clear();
    expect(clock.now()).toEqual(real);
  });

  it('holds still at speed 0', () => {
    let real = T('2026-12-11T01:00:00Z');
    const clock = new DemoClock(null, () => real);
    clock.set(T('2026-12-12T05:44:00Z'), 0);
    real = T('2026-12-11T02:30:00Z');
    expect(clock.now()).toEqual(T('2026-12-12T05:44:00Z'));
  });

  it('rejects a bad time or speed', () => {
    const clock = new DemoClock();
    expect(() => clock.set(new Date(Number.NaN))).toThrow(RangeError);
    expect(() => clock.set(new Date(), -1)).toThrow(RangeError);
    expect(() => clock.set(new Date(), 1000)).toThrow(RangeError);
  });

  it('survives a restart through the database', async () => {
    const db = await createDb('pglite:memory');
    await migrate(db);
    let real = T('2026-12-11T01:00:00Z');
    const clock = await loadClock(db, () => real);
    expect(clock.demo).toBe(false);
    clock.set(T('2026-12-12T03:00:00Z'));
    await saveClock(db, clock);

    real = T('2026-12-11T01:02:00Z');
    const reloaded = await loadClock(db, () => real);
    expect(reloaded.now()).toEqual(T('2026-12-12T03:02:00Z'));

    reloaded.clear();
    await saveClock(db, reloaded);
    expect((await loadClock(db)).demo).toBe(false);
  }, 30_000);
});
