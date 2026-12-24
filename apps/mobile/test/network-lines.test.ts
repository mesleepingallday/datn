import type { NetworkDto, NetworkLineDto, NetworkStation } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { lineById, lineOfStation, shortLineName, stationOnNetwork, toNetwork } from '../src/lib/network-lines';

const st = (code: string, km: number): NetworkStation => ({
  code,
  km,
  nameVi: code,
  nameEn: code,
  province: '',
  lat: km / 100,
  lng: 105,
  facilities: [],
  aliases: [],
});

const line = (id: string, stations: NetworkStation[], kmMarkers = true): NetworkLineDto => ({
  id,
  nameVi: `${id} vi`,
  nameEn: `${id} en`,
  shortVi: `${id} v`,
  shortEn: `${id} e`,
  kmMarkers,
  timetableDate: null,
  stations,
  track: [],
});

const LINES = [
  line('LC', [st('HNO', 0), st('GLA', 5), st('LCA', 294)]),
  line('BN', [st('HNO', 0), st('MMA', 1551), st('SGO', 1726)]),
  line('PT', [st('PTH', 0), st('MMA', 10), st('SGO', 185)], false),
];

describe('toNetwork', () => {
  it('keeps what a current server sends', () => {
    const sent: NetworkDto = { line: [st('HNO', 0)], track: [[105, 21]], lines: LINES };
    expect(toNetwork(sent)).toEqual(sent);
  });

  it('makes one North–South line from an old server without lines', () => {
    const old = toNetwork({ line: [st('HNO', 0), st('SGO', 1726)] });
    expect(old.track).toEqual([]);
    expect(old.lines).toHaveLength(1);
    expect(old.lines[0]).toMatchObject({ id: 'BN', nameVi: 'Hà Nội – Sài Gòn', shortVi: 'Bắc–Nam', kmMarkers: true, timetableDate: null });
    expect(old.lines[0]!.stations.map((s) => s.code)).toEqual(['HNO', 'SGO']);
    expect(old.lines[0]!.track).toEqual([[105, 0, 0], [105, 17.26, 1726]]);
  });

  it('keeps an old server track for the map', () => {
    expect(toNetwork({ line: [st('HNO', 0)], track: [[105, 21], [106, 20]] }).track).toEqual([[105, 21], [106, 20]]);
  });
});

describe('looking up lines', () => {
  it('finds a line, and takes a train without a line id as a main line train', () => {
    expect(lineById(LINES, 'PT')?.id).toBe('PT');
    expect(lineById(LINES, undefined)?.id).toBe('BN');
    expect(lineById(LINES, 'XX')).toBeUndefined();
  });
  it('puts a station on the main line when it is there, else on its first line', () => {
    expect(lineOfStation(LINES, 'HNO')?.id).toBe('BN');
    expect(lineOfStation(LINES, 'MMA')?.id).toBe('BN');
    expect(lineOfStation(LINES, 'LCA')?.id).toBe('LC');
    expect(lineOfStation(LINES, 'PTH')?.id).toBe('PT');
    expect(lineOfStation(LINES, 'XXX')).toBeUndefined();
  });
  it('gives a station with its km on that line', () => {
    expect(stationOnNetwork(LINES, 'MMA')?.km).toBe(1551);
    expect(stationOnNetwork(LINES, 'LCA')?.km).toBe(294);
    expect(stationOnNetwork(LINES, 'XXX')).toBeUndefined();
  });
  it('names a line in short', () => {
    expect(shortLineName(LINES[0]!, 'vi')).toBe('LC v');
    expect(shortLineName(LINES[0]!, 'en')).toBe('LC e');
  });
});
