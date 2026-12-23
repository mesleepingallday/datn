import type { Region } from '../map-geometry';

/** What the camera shows: an area whole, or a place in the middle. A new object moves the map. */
export type MapView = { kind: 'fit'; region: Region } | { kind: 'place'; lat: number; lng: number };

/** The map's height, and how much of it is covered from the top and from the bottom, in points. */
export type MapRoom = { height: number; top: number; bottom: number };

export type Padding = { top: number; right: number; bottom: number; left: number };

/** A place is shown from this zoom on; a map that is closer stays as close. */
export const PLACE_ZOOM = 9;
/** How long the camera takes to get to a new view. */
export const FLIGHT_MS = 800;

/** One line of chips. */
const CHIPS = 72;
/** One line of credits. */
const CREDITS = 48;
/** The controls and, left of them, the name of a station at the end of a line. */
const CONTROLS = 128;
/** The least height an area is fitted into. */
const STRIP = 96;

const topOf = (room: MapRoom) => Math.max(CHIPS, room.top + 8);

/** Room around a fitted area. */
export function fitPadding(room: MapRoom): Padding {
  const top = topOf(room);
  return { top, right: CONTROLS, bottom: Math.max(0, Math.min(room.bottom + CREDITS, room.height - top - STRIP)), left: 24 };
}

/** Room around a place in the middle. */
export function centerPadding(room: MapRoom): Padding {
  return { ...fitPadding(room), left: 0, right: 0 };
}

/** The middle of what a padding leaves free, from the middle of the map. */
export function centerOffset(p: Padding): [number, number] {
  return [(p.left - p.right) / 2, (p.top - p.bottom) / 2];
}

/**
 * Whether the camera is aimed again when the free room changes: always during its flight (the
 * card of the chosen train comes up under it), and a fitted line also later, when it gets more
 * room. With less room, as under the open list, the map stays. So does one the user has moved.
 */
export function shouldAimAgain(p: {
  kind: MapView['kind'];
  /** Since the camera was sent. */
  sinceMs: number;
  touched: boolean;
  before: MapRoom;
  after: MapRoom;
}): boolean {
  if (p.touched) return false;
  if (p.sinceMs < FLIGHT_MS) return true;
  const free = (r: MapRoom) => r.height - r.top - r.bottom;
  return p.kind === 'fit' && free(p.after) > free(p.before);
}

/** A followed train's camera moves on evenly until the next place is due, a second later or sooner. */
export function glideMs(sinceLastMs: number): number {
  return Math.min(1000, Math.max(0, sinceLastMs));
}

export type CameraAt = { lng: number; lat: number; zoom: number };

/** Further than this the map was dragged, not pressed. */
const PAN_PX = 16;
/**
 * A zoom keeps the place under the pointer or between the fingers where it is, and so moves the
 * middle, the more the further away that is: this far at most, to the corner of a large window.
 */
const REACH_PX = 1500;
/** A change of zoom beyond this is a zoom, which may move the middle too. */
const ZOOM_STEP = 0.05;
/** After this long without news the end of a move was lost. */
const LOST_MS = 1500;

/** One move of the map by the user, from its first event to `end`: a pan or a zoom. */
export class UserMove {
  private from: CameraAt | null = null;
  private zoomed = false;
  private lastMs = 0;

  /** Takes where the camera is now; true when the user has dragged the map away. */
  moved(at: CameraAt, nowMs: number): boolean {
    if (!this.busy(nowMs)) {
      this.from = at;
      this.zoomed = false;
    }
    this.lastMs = nowMs;
    const from = this.from!;
    if (Math.abs(at.zoom - from.zoom) > ZOOM_STEP) this.zoomed = true;
    if (this.zoomed) return false;
    const pxPerDegree = (512 * 2 ** at.zoom) / 360;
    const dx = (at.lng - from.lng) * pxPerDegree;
    const dy = ((at.lat - from.lat) * pxPerDegree) / Math.cos((at.lat * Math.PI) / 180);
    const byZoom = REACH_PX * Math.abs(2 ** (at.zoom - from.zoom) - 1);
    return Math.hypot(dx, dy) > PAN_PX + byZoom;
  }

  busy(nowMs: number): boolean {
    return this.from !== null && nowMs - this.lastMs < LOST_MS;
  }

  /** True when a move was under way. */
  end(): boolean {
    const was = this.from !== null;
    this.from = null;
    return was;
  }
}
