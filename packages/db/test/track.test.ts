import { describe, expect, it } from 'vitest';
import { validateTrack } from '../src/dataset';

const pt = (lat: number, lng: number, km: number) => ({ lat, lng, km });

describe('validateTrack', () => {
  const good = { points: [pt(21.02, 105.84, 0), pt(20.9, 105.9, 12.5), pt(10.78, 106.67, 1726)] };

  it('accepts a valid track', () => {
    expect(validateTrack(good)).toEqual({ ok: true, pointCount: 3 });
  });
  it('rejects non-array points and too few points', () => {
    expect(validateTrack({}).ok).toBe(false);
    expect(validateTrack(null).ok).toBe(false);
    expect(validateTrack({ points: [pt(10, 106, 0)] }).ok).toBe(false);
  });
  it('rejects non-finite numbers and points outside Vietnam', () => {
    expect(validateTrack({ points: [pt(10, 106, 0), pt(10, 106, Number.NaN)] }).ok).toBe(false);
    expect(validateTrack({ points: [pt(10, 106, 0), { lat: '10', lng: 106, km: 1 }] }).ok).toBe(false);
    expect(validateTrack({ points: [pt(10, 106, 0), pt(30, 106, 1)] }).ok).toBe(false);
    expect(validateTrack({ points: [pt(10, 106, 0), pt(10, 120, 1)] }).ok).toBe(false);
  });
  it('rejects km that is not strictly increasing', () => {
    const r = validateTrack({ points: [pt(10, 106, 0), pt(10.1, 106, 5), pt(10.2, 106, 5)] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/strictly increasing/);
  });
});
