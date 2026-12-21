import { useCallback, useRef, useState } from 'react';

/**
 * Runs one async action at a time: `busy` is true while it runs (disable the form, show the
 * button spinner), and a second call while busy does nothing, so a double tap sends nothing twice.
 */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, run };
}
