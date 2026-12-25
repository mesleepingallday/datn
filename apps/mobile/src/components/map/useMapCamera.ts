import { useEffect, useRef, type RefObject } from 'react';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { boundsFor } from '../../lib/map-geometry';
import {
  centerPadding,
  fitPadding,
  FLIGHT_MS,
  glideMs,
  shouldAimAgain,
  UserMove,
  type CameraAt,
  type Padding,
} from '../../lib/map/camera';
import type { NetworkMapProps } from '../NetworkMap.types';

type Place = { lat: number; lng: number };

/** A zoom by a button lasts this long. */
const BUTTON_MS = 600;

/** What a renderer can do with its camera; with `ms` 0 it is there at once. */
export type CameraDriver = {
  fit(bounds: [number, number, number, number], padding: Padding, ms: number): void;
  /** To a place, at `PLACE_ZOOM` or closer. */
  fly(place: Place, padding: Padding, ms: number): void;
  /** To a place near by at an even speed, the zoom as it is. */
  glide(place: Place, padding: Padding, ms: number): void;
};

/**
 * One camera for phone and web: it goes to `view`, stays clear of what covers the map (`room`),
 * and keeps `follow` in the middle until the user drags the map. The renderer starts at `view`
 * by itself and reports the user's own moves.
 */
export function useMapCamera(driver: RefObject<CameraDriver | null>, props: Pick<NetworkMapProps, 'view' | 'room' | 'follow' | 'onPan'>) {
  const { view, room, follow } = props;
  const reduceMotion = useReduceMotion();
  // Read when the camera moves; a change of the preference must not move it.
  const latest = useRef({ ...props, reduceMotion });
  latest.current = { ...props, reduceMotion };

  const sent = useRef({ view, room, atMs: 0, touched: false });
  useEffect(() => {
    const s = sent.current;
    const now = Date.now();
    if (s.view === view) {
      if (s.room === room) return;
      const again = shouldAimAgain({ kind: view.kind, sinceMs: now - s.atMs, touched: s.touched, before: s.room, after: room });
      s.room = room;
      if (!again) return;
    }
    sent.current = { view, room, atMs: now, touched: false };
    const ms = latest.current.reduceMotion ? 0 : FLIGHT_MS;
    if (view.kind === 'fit') driver.current?.fit(boundsFor(view.region), fitPadding(room), ms);
    else driver.current?.fly(view, centerPadding(room), ms);
  }, [driver, view, room]);

  const user = useRef(new UserMove()).current;
  const glidedMs = useRef(0);
  const zoomedMs = useRef(0);
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);
  const glide = (place: Place) => {
    clearTimeout(later.current);
    const now = Date.now();
    // The flight to the train and any zoom go first. At a chosen moment no next second comes to take over.
    const wait = Math.max(sent.current.atMs + FLIGHT_MS, zoomedMs.current + BUTTON_MS) - now;
    if (wait > 0) {
      later.current = setTimeout(() => {
        if (latest.current.follow) glide(latest.current.follow);
      }, wait);
      return;
    }
    if (user.busy(now)) return;
    const { room: r, reduceMotion: jump } = latest.current;
    driver.current?.glide(place, centerPadding(r), jump ? 0 : glideMs(now - glidedMs.current));
    glidedMs.current = now;
  };
  useEffect(() => {
    if (!follow) return;
    sent.current.touched = true;
    glide(follow);
    // `room`: the card may grow by a line.
  }, [follow, room]);

  return {
    /** The camera is moved by the user, who is now at `at`. */
    userMoved(at: CameraAt) {
      sent.current.touched = true;
      if (user.moved(at, Date.now()) && latest.current.follow) latest.current.onPan();
    },
    /** The camera stands still. */
    moveEnded() {
      // A zoom may have moved the train out of the middle.
      if (user.end() && latest.current.follow) glide(latest.current.follow);
    },
    /** Zoomed by a button: not a pan, but the user's choice. */
    zoomed() {
      sent.current.touched = true;
      zoomedMs.current = Date.now();
    },
  };
}
