import type { NetworkLine, Train } from '@vr/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { placeableTrains } from '../src/live/placeable';
import { SE3, SE4, stations } from './live-fixtures';

const line = { id: 'BN', stations: stations.map((s, i) => ({ ...s, km: i })) } as unknown as NetworkLine;
const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => void log.mockReset());

it('keeps the trains whose line exists and has every stop', () => {
  expect(placeableTrains([SE3, SE4], [line])).toEqual([SE3, SE4]);
  expect(log).not.toHaveBeenCalled();
});

it('leaves out the others and logs each once', () => {
  const untimed = { ...SE3.stops[1]!, arrMin: null, depMin: null };
  const bad: Train[] = [
    { ...SE3, code: 'P1', lineId: 'XX' },
    { ...SE3, code: 'P2', stops: [...SE3.stops, { ...SE3.stops[0]!, stationCode: 'ZZZ' }] },
    { ...SE3, code: 'P3', stops: [] },
    { ...SE3, code: 'P4', stops: [SE3.stops[0]!, untimed] },
  ];
  expect(placeableTrains([SE3, ...bad], [line])).toEqual([SE3]);
  expect(placeableTrains(bad, [line])).toEqual([]);
  expect(log.mock.calls.map(([m]) => m)).toEqual([
    'Live status leaves out train P1: no rail line XX',
    'Live status leaves out train P2: station ZZZ is not on line BN',
    'Live status leaves out train P3: no stops',
    'Live status leaves out train P4: stop VIN has no time',
  ]);
});
