export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type TileSource = { url: string; attribution: string };

/** The web map's tile source: the build-time env values when set, otherwise OpenStreetMap. */
export function resolveTiles(url: string | undefined, attribution: string | undefined): TileSource {
  return {
    url: url?.trim() || OSM_TILE_URL,
    attribution: attribution?.trim() || OSM_ATTRIBUTION,
  };
}
