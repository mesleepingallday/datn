import { describe, expect, it } from 'vitest';
import { buildPlaces, projectKm, type KnownStation, type PlaceElement } from '../src/main-line-places';

// A straight track due north: 0.01 degrees of latitude is about 1.11 km.
const track = [
  { lat: 10, lng: 106, km: 100 },
  { lat: 10.1, lng: 106, km: 111 },
  { lat: 10.2, lng: 106, km: 122 },
];

const node = (lat: number, lon: number, tags: Record<string, string>): PlaceElement => ({
  type: 'node',
  id: Math.round(lat * 1e6),
  lat,
  lon,
  tags: { railway: 'station', ...tags },
});

describe('projectKm', () => {
  it('interpolates km between the two ends of the nearest segment', () => {
    expect(projectKm({ lat: 10.05, lng: 106.001 }, track)?.km).toBeCloseTo(105.5, 2);
    expect(projectKm({ lat: 10.15, lng: 105.999 }, track)?.km).toBeCloseTo(116.5, 2);
  });

  it('gives the distance to the track', () => {
    // 0.001 degrees of longitude at 10 north is about 110 m.
    expect(projectKm({ lat: 10.05, lng: 106.001 }, track)?.distM).toBeCloseTo(109.5, 0);
  });

  it('clamps to the ends of the track', () => {
    expect(projectKm({ lat: 9.995, lng: 106 }, track)?.km).toBe(100);
  });

  it('takes the first km where the track passes a place twice', () => {
    // In to a terminus and out on the same rails, the way back a few metres apart.
    const spur = [
      { lat: 10, lng: 106, km: 100 },
      { lat: 10.1, lng: 106, km: 111 },
      { lat: 10, lng: 106.00005, km: 122 },
    ];
    expect(projectKm({ lat: 10.05, lng: 106.0001 }, spur)?.km).toBeCloseTo(105.5, 1);
  });

  it('gives nothing further than 1 km from the track', () => {
    expect(projectKm({ lat: 10.05, lng: 106.0095 }, track)).toBeNull();
    expect(projectKm({ lat: 10.05, lng: 106.0085 }, track)).not.toBeNull();
  });
});

describe('buildPlaces', () => {
  const known: KnownStation[] = [{ nameVi: 'Vân Canh', km: 111, lat: 10.1, lng: 106 }];

  it('cleans names, rounds km to 1 decimal and orders by km', () => {
    const { stations } = buildPlaces(
      [node(10.15, 106, { name: 'Ga Tân Vinh' }), node(10.0537, 106, { name: 'ga Hố Nai' })],
      track,
      [],
    );
    expect(stations).toEqual([
      { nameVi: 'Hố Nai', km: 105.9 },
      { nameVi: 'Tân Vinh', km: 116.5 },
    ]);
  });

  it('prefers name:vi and writes names in NFC', () => {
    const { stations } = buildPlaces(
      [node(10.05, 106, { name: 'Ho Nai', 'name:vi': 'Ga Hố Nai'.normalize('NFD') })],
      track,
      [],
    );
    expect(stations).toEqual([{ nameVi: 'Hố Nai', km: 105.5 }]);
  });

  it('keeps the stored km and name of a known station, once', () => {
    const { stations } = buildPlaces(
      [node(10.101, 106, { name: 'Ga Vân Canh' }), node(10.1, 106.0001, { name: 'Vân Canh', railway: 'halt' })],
      track,
      known,
    );
    expect(stations).toEqual([{ nameVi: 'Vân Canh', km: 111 }]);
  });

  it('holds a known station that the capture does not have', () => {
    expect(buildPlaces([], track, known).stations).toEqual([{ nameVi: 'Vân Canh', km: 111 }]);
  });

  it('reports how far the projected km is from the stored km', () => {
    const { checks } = buildPlaces([node(10.11, 106, { name: 'Ga Vân Canh' })], track, known);
    expect(checks).toHaveLength(1);
    expect(checks[0]?.projectedKm).toBeCloseTo(112.1, 1);
    expect(checks[0]?.storedKm).toBe(111);
  });

  it('takes ways and relations by their center', () => {
    const { stations } = buildPlaces(
      [{ type: 'way', id: 1, center: { lat: 10.05, lon: 106 }, tags: { railway: 'halt', name: 'Bãi A' } }],
      track,
      [],
    );
    expect(stations).toEqual([{ nameVi: 'Bãi A', km: 105.5 }]);
  });

  it('takes a name as one however its tone mark is placed', () => {
    const { stations, checks } = buildPlaces(
      [node(10.1, 106, { name: 'Ga Thanh Hóa' }), node(10.05, 106, { name: 'Hoà Duyệt' })],
      track,
      [{ nameVi: 'Thanh Hoá', km: 111, lat: 10.1, lng: 106 }],
    );
    expect(checks).toHaveLength(1);
    expect(stations).toEqual([
      { nameVi: 'Hòa Duyệt', km: 105.5 },
      { nameVi: 'Thanh Hoá', km: 111 },
    ]);
  });

  it('keeps the tone mark of a syllable that goes on after the vowels', () => {
    expect(buildPlaces([node(10.05, 106, { name: 'Hoàn Lão' })], track, []).stations[0]?.nameVi).toBe('Hoàn Lão');
  });

  it('leaves out yards and sites: depots and works, not stations', () => {
    const { stations } = buildPlaces(
      [node(10.01, 106, { name: 'A', railway: 'yard' }), node(10.02, 106, { name: 'B', railway: 'site' })],
      track,
      [],
    );
    expect(stations).toEqual([]);
  });

  it('leaves out urban rail, places without a name and places off the line', () => {
    const { stations } = buildPlaces(
      [
        node(10.01, 106, { name: 'A', station: 'subway' }),
        node(10.02, 106, { name: 'B', station: 'light_rail' }),
        node(10.03, 106, { name: 'C', subway: 'yes' }),
        node(10.04, 106, { name: 'D', network: 'Hanoi Metro' }),
        node(10.05, 106, {}),
        node(10.06, 106.05, { name: 'E' }),
      ],
      track,
      [],
    );
    expect(stations).toEqual([]);
  });

  it('keeps two different places with one name and flags them', () => {
    const { stations, sameName } = buildPlaces(
      [node(10.01, 106, { name: 'Ga Phú' }), node(10.15, 106, { name: 'Phú' })],
      track,
      [],
    );
    expect(stations).toHaveLength(2);
    expect(sameName).toEqual(['Phú']);
  });
});
