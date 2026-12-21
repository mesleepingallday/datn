import { vnToday, type LocalDate } from '@vr/core';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useLiveStatus } from '../state/live';

const TICK_MS = 30_000;

/**
 * Today in Vietnam by the server's clock (demo time when the demo clock runs), not the device's.
 * Re-read every 30 s and when the app returns to the foreground (it may be a new day).
 */
export function useServerToday(): LocalDate {
  const { serverNow } = useLiveStatus();
  const [today, setToday] = useState(() => vnToday(serverNow()));
  useEffect(() => {
    const tick = () => setToday(vnToday(serverNow()));
    tick();
    const id = setInterval(tick, TICK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') tick();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [serverNow]);
  return today;
}
