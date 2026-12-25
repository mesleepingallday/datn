import type { NetworkLineDto, RunSummaryDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { initialMapState, mapReducer, selectionOnLine, type MapState } from '../../src/lib/map/map-state';

const train = { kind: 'train', id: 'SE1@2026-12-23' } as const;
const state = (p: Partial<MapState> = {}): MapState => ({ line: null, selected: null, following: false, at: null, ...p });

describe('mapReducer', () => {
  it('starts with every line, nothing selected, now', () => expect(initialMapState).toEqual(state()));

  it('chooses a line and keeps a selection that is on it', () => {
    const s = state({ selected: train, following: true });
    expect(mapReducer(s, { type: 'line', line: 'BN', keepSelection: true })).toEqual({ ...s, line: 'BN' });
  });
  it('drops a selection of another line, and stops following it', () => {
    const s = state({ line: 'BN', selected: train, following: true });
    expect(mapReducer(s, { type: 'line', line: 'HP', keepSelection: false })).toEqual(state({ line: 'HP' }));
  });
  it('selects one thing at a time; another one ends following, the same one does not', () => {
    const s = state({ selected: train, following: true });
    expect(mapReducer(s, { type: 'select', selected: { ...train } })).toBe(s);
    const hue = { kind: 'station', id: 'HUE' } as const;
    expect(mapReducer(s, { type: 'select', selected: hue })).toEqual(state({ selected: hue }));
    expect(mapReducer(s, { type: 'select', selected: null })).toEqual(state());
  });
  it('shows a place asked for by another screen on the map of every line, now', () => {
    const at = new Date(0);
    const hue = { kind: 'station', id: 'HUE' } as const;
    expect(mapReducer(state({ line: 'HP', selected: train, following: true, at }), { type: 'open', selected: hue })).toEqual(state({ selected: hue }));
  });
  it('follows only a selected train', () => {
    expect(mapReducer(state({ selected: train }), { type: 'follow', on: true }).following).toBe(true);
    expect(mapReducer(state({ selected: train, following: true }), { type: 'follow', on: false }).following).toBe(false);
    expect(mapReducer(state(), { type: 'follow', on: true }).following).toBe(false);
    expect(mapReducer(state({ selected: { kind: 'station', id: 'HUE' } }), { type: 'follow', on: true }).following).toBe(false);
  });
  it('goes to another moment and back, keeping the line, the selection and following', () => {
    const s = state({ line: 'BN', selected: train, following: true });
    const at = new Date('2026-12-24T12:05:00Z');
    expect(mapReducer(s, { type: 'at', at })).toEqual({ ...s, at });
    expect(mapReducer({ ...s, at }, { type: 'at', at: null })).toEqual(s);
    // The same moment again is no change, so nothing is asked again.
    const there = { ...s, at };
    expect(mapReducer(there, { type: 'at', at: new Date(at) })).toBe(there);
    expect(mapReducer(s, { type: 'at', at: null })).toBe(s);
  });
});

describe('selectionOnLine', () => {
  const lines = [
    { id: 'BN', stations: [{ code: 'HNO' }, { code: 'HUE' }] },
    { id: 'HP', stations: [{ code: 'HNO' }, { code: 'HPG' }] },
  ] as unknown as NetworkLineDto[];
  const runs = [{ trainCode: 'SE1', serviceDate: '2026-12-23', lineId: 'BN' }] as RunSummaryDto[];
  const on = (selected: MapState['selected'], line: string | null) => selectionOnLine(selected, line, lines, runs);
  it('knows trains by their line and stations by every line that has them', () => {
    expect(on(train, 'BN')).toBe(true);
    expect(on(train, 'HP')).toBe(false);
    expect(on(train, null)).toBe(true);
    expect(on({ kind: 'station', id: 'HNO' }, 'HP')).toBe(true);
    expect(on({ kind: 'station', id: 'HUE' }, 'HP')).toBe(false);
  });
  it('has a train of an old server on the main line, and one that is gone on none', () => {
    const old = [{ trainCode: 'SE1', serviceDate: '2026-12-23' }] as RunSummaryDto[];
    expect(selectionOnLine(train, 'BN', lines, old)).toBe(true);
    expect(selectionOnLine(train, 'BN', lines, [])).toBe(false);
  });
  it('keeps an incident, whose pin shows with every line', () => expect(on({ kind: 'incident', id: 'i' }, 'HP')).toBe(true));
});
