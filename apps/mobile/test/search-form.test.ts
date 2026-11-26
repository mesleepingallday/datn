import { describe, expect, it } from 'vitest';
import { dateChoices, searchProblem } from '../src/lib/search-form';

describe('search-form', () => {
  it('dateChoices starts today and crosses year', () => {
    expect(dateChoices('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(dateChoices('2026-12-30')).toHaveLength(14);
  });
  it('searchProblem', () => {
    expect(searchProblem(null, 'SGO')).toBe('missing');
    expect(searchProblem('HNO', null)).toBe('missing');
    expect(searchProblem('HNO', 'HNO')).toBe('same');
    expect(searchProblem('HNO', 'SGO')).toBeNull();
  });
});
