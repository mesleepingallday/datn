import { describe, expect, it } from 'vitest';
import { lineOrder, stationCalls, type Station } from '../src/index';
import { SE1, SE2 } from './fixtures';

const station = (code: string, lat: number): Station => ({
  code,
  nameVi: code,
  nameEn: code,
  province: code,
  lat,
  lng: 105,
  facilities: [],
  aliases: [],
});

// Deliberately not in line order.
const stations = [station('SG', 10.8), station('HP', 20.9), station('DN', 16), station('HN', 21)];

describe('lineOrder', () => {
  it('orders stations north to south from both directions, omitting unserved ones', () => {
    expect(lineOrder([SE1, SE2], stations).map((s) => [s.code, s.km])).toEqual([
      ['HN', 0],
      ['DN', 791],
      ['SG', 1726],
    ]);
  });

  it('flips km for a northbound-only train', () => {
    expect(lineOrder([SE2], stations).map((s) => [s.code, s.km])).toEqual([
      ['HN', 0],
      ['DN', 791],
      ['SG', 1726],
    ]);
  });

  it('keeps station fields', () => {
    expect(lineOrder([SE1], stations)[0]).toMatchObject({ code: 'HN', lat: 21, facilities: [] });
  });

  it('returns nothing without trains', () => {
    expect(lineOrder([], stations)).toEqual([]);
  });
});

describe('stationCalls', () => {
  it('sorts by departure time (SE1 leaves DN 10:42, SE2 13:35)', () => {
    expect(stationCalls([SE2, SE1], 'DN').map((c) => c.trainCode)).toEqual(['SE1', 'SE2']);
  });

  it('describes a terminus call', () => {
    const [call] = stationCalls([SE1], 'SG');
    expect(call).toMatchObject({ trainCode: 'SE1', originCode: 'HN', terminusCode: 'SG', depMin: null, dayOffset: 2 });
    expect(call?.arrMin).toBe(5 * 60 + 5);
  });

  it('carries the line and the operating days of the train', () => {
    const [call] = stationCalls([{ ...SE1, lineId: 'HP', operatingDays: 0b1100000 }], 'DN');
    expect(call).toMatchObject({ lineId: 'HP', operatingDays: 0b1100000 });
  });

  it('returns nothing where no train stops', () => {
    expect(stationCalls([SE1], 'HP')).toEqual([]);
  });
});
