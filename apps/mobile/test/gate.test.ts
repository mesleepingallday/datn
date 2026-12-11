import { describe, expect, it } from 'vitest';
import { archContains, archPath, coverScale, type Rect } from '../src/lib/gate';

/** Whether window point (px, py) is inside the arch at `rect` scaled by `s` about its centre. */
function inside(rect: Rect, s: number, px: number, py: number): boolean {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return archContains(rect.width, rect.height, (px - cx) / s + rect.width / 2, (py - cy) / s + rect.height / 2);
}

const corners = (w: number, h: number): [number, number][] => [
  [0, 0],
  [w, 0],
  [0, h],
  [w, h],
];

describe('archContains', () => {
  it('holds the centre, the apex and the base, not the top corners', () => {
    expect(archContains(100, 125, 50, 60)).toBe(true);
    expect(archContains(100, 125, 50, 1)).toBe(true);
    expect(archContains(100, 125, 0, 125)).toBe(true);
    expect(archContains(100, 125, 2, 2)).toBe(false);
    expect(archContains(100, 125, 98, 2)).toBe(false);
  });
});

describe('coverScale', () => {
  const cases: { name: string; rect: Rect; screen: { width: number; height: number } }[] = [
    { name: 'phone, arch at the top', rect: { x: 35, y: 60, width: 320, height: 400 }, screen: { width: 390, height: 844 } },
    { name: 'wide web, arch on the left', rect: { x: 80, y: 80, width: 512, height: 640 }, screen: { width: 1280, height: 800 } },
    { name: 'small arch off-centre', rect: { x: 10, y: 700, width: 60, height: 75 }, screen: { width: 390, height: 844 } },
  ];
  for (const { name, rect, screen } of cases) {
    it(`reaches all four corners: ${name}`, () => {
      const s = coverScale(rect, screen);
      for (const [x, y] of corners(screen.width, screen.height)) expect(inside(rect, s, x, y)).toBe(true);
      // and not far more than needed: at 90% some corner is still outside
      expect(corners(screen.width, screen.height).some(([x, y]) => !inside(rect, s * 0.9, x, y))).toBe(true);
    });
  }

  it('is 1 for an empty rect', () => {
    expect(coverScale({ x: 0, y: 0, width: 0, height: 0 }, { width: 390, height: 844 })).toBe(1);
  });
});

describe('archPath', () => {
  it('runs through the apex at the top centre', () => {
    expect(archPath(100, 125)).toBe('M0 125L0 65Q50 -65 100 65L100 125Z');
  });
});
