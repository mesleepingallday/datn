import type { LiveSnapshotDto, NetworkLineDto } from '@vr/core';
import { useEffect, useRef, useState } from 'react';
import { corrections, keepIfSame, moveBack, placeTrains, readAt, type PlacedTrain } from '../lib/map/positions';
import { useLiveStatus } from '../state/live';

const TICK_MS = 1000;
/** A correction by the server is worked off in this time, in steps small enough to look smooth. */
const GLIDE_MS = 1000;
const GLIDE_STEP_MS = 100;

/**
 * Where the trains are now by the server's clock, every second. The list keeps its identity while
 * no train moves. With `active: false` nothing ticks: a new snapshot is shown as it was read.
 */
export function useTrainPositions(
  snapshot: LiveSnapshotDto | undefined,
  lines: ReadonlyMap<string, NetworkLineDto>,
  { active }: { active: boolean },
): PlacedTrain[] {
  const { serverNow, epoch } = useLiveStatus();
  // Until the server's clock is known `serverNow` is the device's, which a demo clock can be days from.
  const synced = epoch !== null;
  const [trains, setTrains] = useState<PlacedTrain[]>([]);
  const shown = useRef({ trains, snapshot: undefined as LiveSnapshotDto | undefined });

  useEffect(() => {
    if (!snapshot) return;
    const show = (next: PlacedTrain[]) => {
      shown.current = { trains: keepIfSame(shown.current.trains, next), snapshot };
      setTrains(shown.current.trains);
    };
    const place = () => placeTrains(snapshot, lines, active && synced ? serverNow() : readAt(snapshot));
    if (!active) {
      if (shown.current.snapshot !== snapshot) show(place());
      return;
    }
    const off = corrections(shown.current.trains, place(), lines);
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const left = 1 - (Date.now() - start) / GLIDE_MS;
      const gliding = off.size > 0 && left > 0;
      show(gliding ? moveBack(place(), off, left, lines) : place());
      timer = setTimeout(tick, gliding ? GLIDE_STEP_MS : TICK_MS);
    };
    tick();
    return () => clearTimeout(timer);
  }, [snapshot, lines, active, synced, serverNow]);

  return trains;
}
