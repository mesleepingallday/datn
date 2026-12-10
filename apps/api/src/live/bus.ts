import type { ClockDto, NoticeDto } from '@vr/core';

/** What the live stream (`GET /live/stream`) forwards to every open client. */
export type BusEvent = { type: 'notice'; notice: NoticeDto } | { type: 'clock'; clock: ClockDto };

/**
 * In-process fan-out for live events. PGlite is single-process, so every
 * writer (the scenario controls) and every SSE client live in this process.
 */
export class LiveBus {
  readonly #subscribers = new Set<(event: BusEvent) => void>();

  /** Delivers to every subscriber; one failing subscriber does not stop the others. */
  publish(event: BusEvent): void {
    for (const fn of [...this.#subscribers]) {
      try {
        fn(event);
      } catch (err) {
        console.error('live bus subscriber failed', err);
      }
    }
  }

  /** Returns the unsubscribe function. */
  subscribe(fn: (event: BusEvent) => void): () => void {
    this.#subscribers.add(fn);
    return () => {
      this.#subscribers.delete(fn);
    };
  }

  get subscriberCount(): number {
    return this.#subscribers.size;
  }
}
