import { useEffect, useSyncExternalStore } from 'react';

/**
 * How far the floating chat button is raised above its usual place, so a bottom sheet or panel
 * does not cover it (or it does not cover the sheet). A module store, so no provider is needed:
 * every mounted `useFabLift(px)` registers its lift and the button takes the largest.
 */
const lifts = new Map<symbol, number>();
const listeners = new Set<() => void>();
let current = 0;

function emit() {
  const next = Math.max(0, ...lifts.values());
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => current;

/** While mounted (and `px` > 0), raises the floating chat button by `px` dp. */
export function useFabLift(px: number) {
  useEffect(() => {
    const key = Symbol('fab-lift');
    lifts.set(key, Math.max(0, px));
    emit();
    return () => {
      lifts.delete(key);
      emit();
    };
  }, [px]);
}

/** The current lift in dp, for the floating chat button. */
export function useFabLiftValue(): number {
  return useSyncExternalStore(subscribe, read, read);
}
