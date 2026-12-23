import type { LiveSnapshotDto, NetworkLineDto } from '@vr/core';
import { useEffect, useRef, useState } from 'react';
import { corrections, keepIfSame, moveBack, nextTick, placeTrains, readAt, type PlacedTrain } from '../lib/map/positions';
import { useLiveStatus } from '../state/live';

/**
 * Where the trains are now by the server's clock, every second. The list keeps its identity while
 * no train moves. With `active: false` nothing ticks: the trains stay, and a new snapshot is shown
 * as it was read. `receivedMs` is the local time the snapshot came.
 */
export function useTrainPositions(
  snapshot: LiveSnapshotDto | undefined,
  lines: ReadonlyMap<string, NetworkLineDto>,
  { active, receivedMs }: { active: boolean; receivedMs: number },
): PlacedTrain[] {
  const { serverNow, epoch, speed } = useLiveStatus();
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
    const isNew = () => shown.current.snapshot !== snapshot;
    if (!active) {
      if (isNew()) show(placeTrains(snapshot, lines, readAt(snapshot)));
      return;
    }
    const look = (glideFromMs: number | null) =>
      nextTick({
        snapshot,
        receivedMs,
        isNew: isNew(),
        clock: synced ? { serverMs: serverNow().getTime(), speed } : null,
        localMs: Date.now(),
        glideFromMs,
      });
    const { at: first } = look(null);
    const off = first ? corrections(shown.current.trains, placeTrains(snapshot, lines, first), lines) : new Map<string, number>();
    const glideFrom = off.size > 0 ? Date.now() : null;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const { at, share, delayMs } = look(glideFrom);
      if (at) {
        const placed = placeTrains(snapshot, lines, at);
        show(share > 0 ? moveBack(placed, off, share, lines) : placed);
      }
      timer = setTimeout(tick, delayMs);
    };
    tick();
    return () => clearTimeout(timer);
  }, [snapshot, receivedMs, lines, active, synced, speed, serverNow]);

  return trains;
}
