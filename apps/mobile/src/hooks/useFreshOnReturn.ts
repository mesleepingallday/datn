import { useEffect, useState } from 'react';
import { isStale } from '../lib/map/positions';

type Polled = { dataUpdatedAt: number; refetch(options: { cancelRefetch: boolean }): Promise<unknown> };

/**
 * A poll that starts again waits a whole interval before it asks. This asks at once when `showing`
 * turns true and the last answer is older than that; `waiting` until the new answer is there.
 * `shownSince` is the local time it last turned true.
 */
export function useFreshOnReturn({ dataUpdatedAt, refetch }: Polled, showing: boolean, pollMs: number): { waiting: boolean; shownSince: number } {
  const [shown, setShown] = useState({ showing, since: Date.now() });
  // During the render, so that not even one is drawn from the old answer as if it were live.
  if (shown.showing !== showing) setShown({ showing, since: Date.now() });
  const waiting = showing && isStale(dataUpdatedAt, shown.since, pollMs);
  useEffect(() => {
    // Not twice: the query may be asking already.
    if (waiting) void refetch({ cancelRefetch: false });
  }, [waiting, shown.since, refetch]);
  return { waiting, shownSince: shown.since };
}
