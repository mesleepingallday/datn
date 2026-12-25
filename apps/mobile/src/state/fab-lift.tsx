import { useIsFocused } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * How far the floating chat button is moved from its usual place, so a bottom sheet or panel does
 * not cover it (or it does not cover the sheet). Module stores, so no provider is needed: every
 * mounted `useFabLift(px)` or `useFabShift(px)` registers its own and the button takes the largest.
 */
function createOffset(name: string) {
  const offsets = new Map<symbol, number>();
  const listeners = new Set<() => void>();
  let current = 0;

  const emit = () => {
    const next = Math.max(0, ...offsets.values());
    if (next === current) return;
    current = next;
    for (const l of listeners) l();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const read = () => current;

  return {
    /** A tab that is not showing stays mounted; what it has open must not move the button elsewhere. */
    useOffset(px: number) {
      const showing = useIsFocused();
      useEffect(() => {
        if (!showing) return;
        const key = Symbol(name);
        offsets.set(key, Math.max(0, px));
        emit();
        return () => {
          offsets.delete(key);
          emit();
        };
      }, [px, showing]);
    },
    useValue: () => useSyncExternalStore(subscribe, read, read),
  };
}

const lift = createOffset('fab-lift');
const shift = createOffset('fab-shift');

/** While the screen shows (and `px` > 0), raises the floating chat button by `px` dp. */
export const useFabLift = lift.useOffset;
/** The current lift in dp, for the floating chat button. */
export const useFabLiftValue = lift.useValue;
/** While the screen shows, moves the floating chat button `px` dp to the left, clear of a column at the right. */
export const useFabShift = shift.useOffset;
export const useFabShiftValue = shift.useValue;
