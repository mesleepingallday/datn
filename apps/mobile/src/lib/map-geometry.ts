export type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

type Point = { lat: number; lng: number };

const VIETNAM: Region = { latitude: 16.0, longitude: 107.0, latitudeDelta: 14, longitudeDelta: 8 };
const PADDING = 1.1;

export function regionFor(points: Point[], focus?: Point): Region {
  if (focus) return { latitude: focus.lat, longitude: focus.lng, latitudeDelta: 0.5, longitudeDelta: 0.5 };
  if (points.length === 0) return VIETNAM;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: (maxLat - minLat) * PADDING,
    longitudeDelta: (maxLng - minLng) * PADDING,
  };
}
