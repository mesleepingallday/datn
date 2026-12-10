import { getDemoClock, setDemoClock, type Db, type DemoClockState } from '@vr/db';

/**
 * The server's clock. Real time by default; when a demo anchor is set it runs
 * from `anchorDemo` at `speed` times real time, and speed 0 freezes it (the
 * scenario's step mode, ADR-0003). Every live read, search's default date and
 * the assistant's date use `now()`.
 */
export class DemoClock {
  #state: DemoClockState | null;
  readonly #realNow: () => Date;

  constructor(state: DemoClockState | null = null, realNow: () => Date = () => new Date()) {
    this.#state = state;
    this.#realNow = realNow;
  }

  now(): Date {
    const real = this.#realNow();
    const s = this.#state;
    if (!s) return real;
    const elapsed = real.getTime() - s.anchorReal.getTime();
    return new Date(s.anchorDemo.getTime() + elapsed * s.speed);
  }

  get demo(): boolean {
    return this.#state !== null;
  }

  get speed(): number {
    return this.#state?.speed ?? 1;
  }

  get state(): DemoClockState | null {
    return this.#state;
  }

  /** Runs the clock from `demoNow`, starting at the current real time; speed 0 holds it at `demoNow`. */
  set(demoNow: Date, speed = 1): DemoClockState {
    if (!Number.isFinite(demoNow.getTime())) throw new RangeError('Invalid demo time');
    if (!(speed >= 0 && speed <= 600)) throw new RangeError(`Invalid clock speed ${speed}`);
    this.#state = { anchorReal: this.#realNow(), anchorDemo: demoNow, speed };
    return this.#state;
  }

  /** Back to real time. */
  clear(): void {
    this.#state = null;
  }
}

/** The clock as last saved, so a restart keeps demo time. */
export async function loadClock(db: Db, realNow?: () => Date): Promise<DemoClock> {
  return new DemoClock(await getDemoClock(db), realNow);
}

export async function saveClock(db: Db, clock: DemoClock): Promise<void> {
  await setDemoClock(db, clock.state);
}
