import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Rect } from '../lib/gate';

/** One run of the gate reveal: where the onboarding arch sits in the window, and its shape. */
type GateRun = { rect: Rect; rise: number; baseRadius: number };

type Gate = {
  /** The run in progress, or null. */
  run: GateRun | null;
  /** Starts the reveal from the arch at `run.rect`; the overlay finishes onboarding itself. */
  start(run: GateRun): void;
  /** Called by the overlay once it has faded out. */
  clear(): void;
};

const GateContext = createContext<Gate | null>(null);

/** Holds the gate reveal's state, shared by onboarding (which starts it) and the root overlay. */
export function GateProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState<GateRun | null>(null);
  const start = useCallback((r: GateRun) => setRun((cur) => cur ?? r), []);
  const clear = useCallback(() => setRun(null), []);
  const value = useMemo(() => ({ run, start, clear }), [run, start, clear]);
  return <GateContext.Provider value={value}>{children}</GateContext.Provider>;
}

export function useGate(): Gate {
  const ctx = useContext(GateContext);
  if (!ctx) throw new Error('useGate must be used inside GateProvider');
  return ctx;
}

export type { GateRun };
