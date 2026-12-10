import { describe, expect, it } from 'vitest';
import { draftReducer, effectiveDate, initialDraft, parseSide, type SearchDraft } from '../src/lib/search-draft';

const draft = (over: Partial<SearchDraft> = {}): SearchDraft => ({ ...initialDraft, ...over });

describe('draftReducer', () => {
  it('starts with nothing chosen', () => {
    expect(initialDraft).toEqual({ from: null, to: null, date: null });
  });

  it('setStation fills one side and leaves the other as it was', () => {
    const a = draftReducer(draft({ to: 'DNA' }), { type: 'setStation', side: 'from', code: 'HNO' });
    expect(a).toEqual(draft({ from: 'HNO', to: 'DNA' }));
    const b = draftReducer(a, { type: 'setStation', side: 'to', code: 'HUE' });
    expect(b).toEqual(draft({ from: 'HNO', to: 'HUE' }));
  });

  it('choosing the station already on the other side swaps the two', () => {
    const start = draft({ from: 'HNO', to: 'DNA' });
    expect(draftReducer(start, { type: 'setStation', side: 'from', code: 'DNA' })).toEqual(
      draft({ from: 'DNA', to: 'HNO' }),
    );
    expect(draftReducer(start, { type: 'setStation', side: 'to', code: 'HNO' })).toEqual(
      draft({ from: 'DNA', to: 'HNO' }),
    );
    // With nothing on the chosen side, the other side is simply cleared.
    expect(draftReducer(draft({ to: 'DNA' }), { type: 'setStation', side: 'from', code: 'DNA' })).toEqual(
      draft({ from: 'DNA' }),
    );
  });

  it('setStation with the same station returns the same draft', () => {
    const start = draft({ from: 'HNO' });
    expect(draftReducer(start, { type: 'setStation', side: 'from', code: 'HNO' })).toBe(start);
  });

  it('swap exchanges the stations and keeps the date', () => {
    const start = draft({ from: 'HNO', to: null, date: '2026-12-12' });
    expect(draftReducer(start, { type: 'swap' })).toEqual(draft({ from: null, to: 'HNO', date: '2026-12-12' }));
  });

  it('setDate keeps the stations', () => {
    const start = draft({ from: 'HNO', to: 'SGO' });
    expect(draftReducer(start, { type: 'setDate', date: '2026-12-20' })).toEqual(
      draft({ from: 'HNO', to: 'SGO', date: '2026-12-20' }),
    );
  });

  it('applyRoute sets both sides and keeps the date', () => {
    const start = draft({ from: 'SGO', date: '2026-12-13' });
    expect(draftReducer(start, { type: 'applyRoute', from: 'HNO', to: 'HUE' })).toEqual(
      draft({ from: 'HNO', to: 'HUE', date: '2026-12-13' }),
    );
  });
});

describe('effectiveDate', () => {
  it('no date chosen means today', () => {
    expect(effectiveDate(draft(), '2026-12-11')).toBe('2026-12-11');
  });
  it('a chosen date that is today or later is kept', () => {
    expect(effectiveDate(draft({ date: '2026-12-11' }), '2026-12-11')).toBe('2026-12-11');
    expect(effectiveDate(draft({ date: '2027-01-02' }), '2026-12-31')).toBe('2027-01-02');
  });
  it('a date that has passed (the app stayed open past midnight) falls back to today', () => {
    expect(effectiveDate(draft({ date: '2026-12-10' }), '2026-12-11')).toBe('2026-12-11');
  });
});

describe('parseSide', () => {
  it('accepts from and to', () => {
    expect(parseSide('from')).toBe('from');
    expect(parseSide('to')).toBe('to');
  });
  it('anything else is not a side', () => {
    expect(parseSide(undefined)).toBeNull();
    expect(parseSide('')).toBeNull();
    expect(parseSide('From')).toBeNull();
    expect(parseSide(['from', 'to'])).toBeNull();
  });
});
