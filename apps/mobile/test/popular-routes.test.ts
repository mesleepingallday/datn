import { describe, expect, it } from 'vitest';
import { homeRoutes, POPULAR_ROUTES, relativeDay } from '../src/lib/popular-routes';

describe('homeRoutes', () => {
  it('falls back to the popular routes without recents', () => {
    expect(homeRoutes([])).toEqual({ kind: 'popular', routes: POPULAR_ROUTES });
  });
  it('prefers the recents', () => {
    const recents = [{ from: 'HNO', to: 'SGO' }];
    expect(homeRoutes(recents)).toEqual({ kind: 'recent', routes: recents });
  });
  it('lists the spec pairs', () => {
    expect(POPULAR_ROUTES.map((r) => `${r.from}-${r.to}`)).toEqual(['HNO-HUE', 'HNO-DNA', 'DNA-NTR', 'SGO-NTR']);
  });
});

describe('relativeDay', () => {
  it('names today and tomorrow, across a year end', () => {
    expect(relativeDay('2026-12-31', '2026-12-31')).toBe('today');
    expect(relativeDay('2026-12-31', '2027-01-01')).toBe('tomorrow');
    expect(relativeDay('2026-12-11', '2026-12-13')).toBeNull();
  });
});
