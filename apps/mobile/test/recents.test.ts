import { describe, expect, it } from 'vitest';
import { addRecent, MAX_RECENTS, parseRecents, recentStations, serializeRecents } from '../src/lib/recents';

describe('addRecent', () => {
  it('puts the newest route first', () => {
    const list = addRecent(addRecent([], { from: 'HNO', to: 'DNA' }), { from: 'SGO', to: 'NTR' });
    expect(list).toEqual([
      { from: 'SGO', to: 'NTR' },
      { from: 'HNO', to: 'DNA' },
    ]);
  });

  it('moves a route searched again to the front instead of listing it twice', () => {
    const list = [
      { from: 'SGO', to: 'NTR' },
      { from: 'HNO', to: 'DNA' },
    ];
    expect(addRecent(list, { from: 'HNO', to: 'DNA' })).toEqual([
      { from: 'HNO', to: 'DNA' },
      { from: 'SGO', to: 'NTR' },
    ]);
  });

  it('treats the return trip as a different route', () => {
    expect(addRecent([{ from: 'HNO', to: 'DNA' }], { from: 'DNA', to: 'HNO' })).toEqual([
      { from: 'DNA', to: 'HNO' },
      { from: 'HNO', to: 'DNA' },
    ]);
  });

  it(`keeps at most ${MAX_RECENTS}`, () => {
    let list = addRecent([], { from: 'HNO', to: 'VIN' });
    list = addRecent(list, { from: 'HNO', to: 'HUE' });
    list = addRecent(list, { from: 'HNO', to: 'DNA' });
    list = addRecent(list, { from: 'HNO', to: 'SGO' });
    expect(MAX_RECENTS).toBe(3);
    expect(list).toEqual([
      { from: 'HNO', to: 'SGO' },
      { from: 'HNO', to: 'DNA' },
      { from: 'HNO', to: 'HUE' },
    ]);
  });

  it('ignores a route that is not a search (same or missing station)', () => {
    const list = [{ from: 'HNO', to: 'DNA' }];
    expect(addRecent(list, { from: 'HUE', to: 'HUE' })).toBe(list);
    expect(addRecent(list, { from: '', to: 'HUE' })).toBe(list);
  });

  it('does not change the list it is given', () => {
    const list = [{ from: 'HNO', to: 'DNA' }];
    addRecent(list, { from: 'SGO', to: 'NTR' });
    expect(list).toEqual([{ from: 'HNO', to: 'DNA' }]);
  });
});

describe('parseRecents', () => {
  it('nothing stored gives no recents', () => {
    expect(parseRecents(null)).toEqual([]);
    expect(parseRecents(undefined)).toEqual([]);
    expect(parseRecents('')).toEqual([]);
  });

  it('broken or foreign JSON gives no recents instead of throwing', () => {
    expect(parseRecents('{')).toEqual([]);
    expect(parseRecents('null')).toEqual([]);
    expect(parseRecents('{"from":"HNO","to":"DNA"}')).toEqual([]);
    expect(parseRecents('"HNO"')).toEqual([]);
  });

  it('keeps the valid entries, in order, deduplicated and capped', () => {
    const stored = JSON.stringify([
      { from: 'HNO', to: 'DNA' },
      { from: 'HNO' },
      'SGO',
      null,
      { from: 1, to: 'HUE' },
      { from: 'HUE', to: 'HUE' },
      { from: 'HNO', to: 'DNA' },
      { from: 'SGO', to: 'NTR', extra: true },
      { from: 'DNA', to: 'HUE' },
      { from: 'VIN', to: 'HNO' },
    ]);
    expect(parseRecents(stored)).toEqual([
      { from: 'HNO', to: 'DNA' },
      { from: 'SGO', to: 'NTR' },
      { from: 'DNA', to: 'HUE' },
    ]);
  });

  it('round-trips through serializeRecents', () => {
    const list = addRecent(addRecent([], { from: 'HNO', to: 'DNA' }), { from: 'SGO', to: 'NTR' });
    expect(parseRecents(serializeRecents(list))).toEqual(list);
  });
});

describe('recentStations', () => {
  it('lists each station once, most recent route first, departure before arrival', () => {
    const list = [
      { from: 'HUE', to: 'DNA' },
      { from: 'HNO', to: 'HUE' },
      { from: 'SGO', to: 'HNO' },
    ];
    expect(recentStations(list)).toEqual(['HUE', 'DNA', 'HNO', 'SGO']);
  });
  it('is empty with no recents', () => {
    expect(recentStations([])).toEqual([]);
  });
});
