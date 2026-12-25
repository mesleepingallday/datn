import { describe, expect, it } from 'vitest';
import { centerOffset, centerPadding, fitPadding, glideMs, shouldAimAgain, UserMove, type MapRoom } from '../../src/lib/map/camera';

const phone: MapRoom = { height: 700, top: 0, bottom: 56 };

describe('fitPadding', () => {
  it('leaves the chips, the controls, the credits and what stands at the bottom free', () => {
    expect(fitPadding(phone)).toEqual({ top: 72, right: 128, bottom: 104, left: 24 });
    expect(fitPadding({ height: 700, top: 104, bottom: 0 })).toMatchObject({ top: 112, bottom: 48 });
  });
  it('keeps a strip to fit into on a short map', () => {
    const p = fitPadding({ height: 506, top: 0, bottom: 400 });
    expect(506 - p.top - p.bottom).toBe(96);
  });
});

describe('centerPadding', () => {
  it('puts a place in the middle of what is not covered', () => {
    const p = centerPadding(phone);
    expect(p).toEqual({ top: 72, right: 0, bottom: 104, left: 0 });
    // 700 high, free from 72 to 596: the middle is 334, 16 above the map's own.
    expect(centerOffset(p)).toEqual([0, -16]);
  });
});

describe('shouldAimAgain', () => {
  const fit = { kind: 'fit', sinceMs: 5000, touched: false, before: phone, after: { ...phone, bottom: 300 } } as const;
  it('aims a move under way again when the card comes up under it', () => {
    expect(shouldAimAgain({ ...fit, kind: 'place', sinceMs: 200 })).toBe(true);
    expect(shouldAimAgain({ ...fit, kind: 'place' })).toBe(false);
  });
  it('fits a line again when there is more room, and leaves it when there is less', () => {
    expect(shouldAimAgain(fit)).toBe(false);
    expect(shouldAimAgain({ ...fit, before: { ...phone, bottom: 460 }, after: phone })).toBe(true);
    expect(shouldAimAgain({ ...fit, before: phone, after: { ...phone, height: 760 } })).toBe(true);
  });
  it('never moves a map the user has moved', () => {
    expect(shouldAimAgain({ ...fit, before: { ...phone, bottom: 460 }, after: phone, touched: true })).toBe(false);
    expect(shouldAimAgain({ ...fit, sinceMs: 200, touched: true })).toBe(false);
  });
});

describe('glideMs', () => {
  it('lasts until the next place is due', () => {
    expect(glideMs(1004)).toBe(1000);
    expect(glideMs(100)).toBe(100);
    expect(glideMs(30_000)).toBe(1000);
  });
});

describe('UserMove', () => {
  const at = { lng: 106, lat: 16, zoom: 9 };
  // One pixel at zoom 9 is 360 / (512 * 2^9) degrees of longitude.
  const px = 360 / (512 * 2 ** 9);
  it('is a pan once the map has gone further than a shaky press', () => {
    const m = new UserMove();
    expect(m.moved(at, 0)).toBe(false);
    expect(m.moved({ ...at, lng: at.lng + 8 * px }, 20)).toBe(false);
    expect(m.moved({ ...at, lng: at.lng + 20 * px }, 40)).toBe(true);
    m.end();
    expect(m.moved(at, 60)).toBe(false);
    expect(m.moved({ ...at, lat: at.lat + 20 * px }, 80)).toBe(true);
  });
  it('is no pan while the user zooms, also when the middle moves with the fingers', () => {
    const m = new UserMove();
    m.moved(at, 0);
    expect(m.moved({ ...at, lng: at.lng + 10 * px, zoom: 9.2 }, 20)).toBe(false);
    expect(m.moved({ lng: at.lng + 60 * px, lat: at.lat, zoom: 9.01 }, 40)).toBe(false);
  });
  it('is no pan while a slow zoom around a far pointer moves the middle', () => {
    // 900 px right of the middle, as at the edge of a wide window, one small step of zoom at a time.
    for (const way of [1, -1]) {
      const m = new UserMove();
      for (let step = 0; step <= 10; step++) {
        const dz = way * step * 0.01;
        expect(m.moved({ lng: at.lng + 900 * px * (1 - 2 ** -dz), lat: at.lat, zoom: at.zoom + dz }, step * 20)).toBe(false);
      }
    }
  });
  it('is a pan when two fingers drag far with hardly a zoom', () => {
    const m = new UserMove();
    m.moved(at, 0);
    expect(m.moved({ lng: at.lng + 60 * px, lat: at.lat, zoom: 9.01 }, 20)).toBe(true);
  });
  it('holds the camera while it lasts, and not for ever if its end is lost', () => {
    const m = new UserMove();
    expect(m.busy(0)).toBe(false);
    expect(m.end()).toBe(false);
    m.moved(at, 1000);
    expect(m.busy(1500)).toBe(true);
    expect(m.busy(4000)).toBe(false);
    // A move after that is a new one: it counts from its own start.
    expect(m.moved({ ...at, lng: at.lng + 50 * px }, 5000)).toBe(false);
    expect(m.end()).toBe(true);
    expect(m.busy(5000)).toBe(false);
  });
});
