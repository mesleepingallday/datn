/**
 * The arch geometry (Bol's parabola gate) and the onboarding gate reveal. Pure: no react-native.
 */

/** The curve's default height as a share of the width: the same arch at every size and aspect. */
const RISE = 0.65;

type ArchOptions = {
  /**
   * The curve's height as a share of the width (default 0.65). Below the curve the sides are
   * straight. At or above height ÷ width the curve takes the whole height: a pure parabola
   * standing on its base corners, like the HUST gate.
   */
  rise?: number;
  /** Rounds the two base corners; limited by the straight sides (none for a pure parabola). */
  baseRadius?: number;
  /** Shrinks the outline evenly on all sides, e.g. by half a stroke so the stroke stays inside. */
  inset?: number;
  /** Leaves the base open (∩), for an outline. */
  open?: boolean;
};

/** Where the straight sides end and the curve starts, for a box `width × height`. */
function shoulderY(width: number, height: number, rise: number, inset = 0): number {
  return inset + Math.min(Math.max(rise, 0) * (width - 2 * inset), height - 2 * inset);
}

/**
 * The arch outline for a `width × height` box, as an SVG path: straight sides up to the
 * shoulder, then one quadratic Bézier, which is a parabola, through the apex at the top centre.
 * The control point sits as far above the apex as the apex is above the shoulder line, so the
 * curve's midpoint lands exactly on the top edge.
 */
function archPath(width: number, height: number, { rise = RISE, baseRadius = 0, inset = 0, open = false }: ArchOptions = {}): string {
  const l = inset;
  const r = width - inset;
  const t = inset;
  const b = height - inset;
  const ys = shoulderY(width, height, rise, inset);
  const cx = (l + r) / 2;
  const cy = 2 * t - ys; // B(½) = ¼·ys + ½·cy + ¼·ys = t
  const rr = open ? 0 : Math.max(0, Math.min(baseRadius, b - ys, (r - l) / 2));
  const curve = `L${l} ${ys}Q${cx} ${cy} ${r} ${ys}`;
  if (open) return `M${l} ${b}${curve}L${r} ${b}`;
  if (rr === 0) return `M${l} ${b}${curve}L${r} ${b}Z`;
  return `M${l} ${b - rr}${curve}L${r} ${b - rr}A${rr} ${rr} 0 0 1 ${r - rr} ${b}L${l + rr} ${b}A${rr} ${rr} 0 0 1 ${l} ${b - rr}Z`;
}

/**
 * Whether the point (x, y), in the box's own coordinates, lies inside the arch (square base
 * corners). The control point is centred, so the curve is y = ys − 4u(1−u)·ys with u the share
 * of the width: the arch is convex.
 */
function archContains(width: number, height: number, x: number, y: number, rise = RISE): boolean {
  if (x < 0 || x > width || y > height) return false;
  const ys = shoulderY(width, height, rise);
  const u = width > 0 ? x / width : 0.5;
  return y >= ys - 4 * u * (1 - u) * ys;
}

type Rect = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };

/**
 * The gate reveal: how far the arch at `rect` (window coordinates) must scale about its own
 * centre to cover all four corners of `screen`, times a small margin. The arch is convex around
 * its centre, so a larger scale never uncovers a corner, and a bisection finds the smallest.
 */
function coverScale(rect: Rect, screen: Size, rise = RISE, margin = 1.04): number {
  if (!(rect.width > 0 && rect.height > 0)) return 1;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const corners: [number, number][] = [
    [0, 0],
    [screen.width, 0],
    [0, screen.height],
    [screen.width, screen.height],
  ];
  const covers = (s: number) =>
    corners.every(([px, py]) =>
      archContains(rect.width, rect.height, (px - cx) / s + rect.width / 2, (py - cy) / s + rect.height / 2, rise),
    );
  if (covers(1)) return margin;
  let lo = 1;
  let hi = 2;
  while (!covers(hi) && hi < 1e6) hi *= 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (covers(mid)) hi = mid;
    else lo = mid;
  }
  return hi * margin;
}

export { archContains, archPath, coverScale, RISE };
export type { ArchOptions, Rect, Size };
