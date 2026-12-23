export type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

type Point = { lat: number; lng: number };

const VIETNAM: Region = { latitude: 16.0, longitude: 107.0, latitudeDelta: 14, longitudeDelta: 8 };
const PADDING = 1.1;
const MIN_DELTA = 0.5;

export function regionFor(points: Point[], focus?: Point): Region {
  if (focus) return { latitude: focus.lat, longitude: focus.lng, latitudeDelta: MIN_DELTA, longitudeDelta: MIN_DELTA };
  if (points.length === 0) return VIETNAM;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * PADDING, MIN_DELTA),
    longitudeDelta: Math.max((maxLng - minLng) * PADDING, MIN_DELTA),
  };
}

/** Room around fitted bounds, in points: the line chips stand at the top, the controls at the right, one line of credits at the bottom. */
export const FIT_PADDING = { top: 72, right: 80, bottom: 48, left: 24 };

/** Camera bounds for a region as [west, south, east, north] (MapLibre v11 LngLatBounds). */
export function boundsFor(r: Region): [number, number, number, number] {
  return [
    r.longitude - r.longitudeDelta / 2,
    r.latitude - r.latitudeDelta / 2,
    r.longitude + r.longitudeDelta / 2,
    r.latitude + r.latitudeDelta / 2,
  ];
}
