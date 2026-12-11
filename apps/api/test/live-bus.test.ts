import { describe, expect, it, vi } from 'vitest';
import { LiveBus, type BusEvent } from '../src/live/bus';

const clockEvent: BusEvent = { type: 'clock', clock: { now: '2026-12-12T05:44:00.000Z', demo: true, speed: 0, epoch: 'e1' } };

describe('LiveBus', () => {
  it('delivers to every subscriber until it unsubscribes', () => {
    const bus = new LiveBus();
    const a: BusEvent[] = [];
    const b: BusEvent[] = [];
    const offA = bus.subscribe((e) => a.push(e));
    bus.subscribe((e) => b.push(e));
    bus.publish(clockEvent);
    offA();
    bus.publish(clockEvent);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(2);
    expect(bus.subscriberCount).toBe(1);
  });

  it('keeps delivering when one subscriber throws', () => {
    const bus = new LiveBus();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const got: BusEvent[] = [];
    bus.subscribe(() => {
      throw new Error('boom');
    });
    bus.subscribe((e) => got.push(e));
    bus.publish(clockEvent);
    expect(got).toHaveLength(1);
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});
