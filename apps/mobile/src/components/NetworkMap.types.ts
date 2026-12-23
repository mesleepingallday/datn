import type { IncidentSummaryDto, NetworkStation, RunSummaryDto } from '@vr/core';
import type { Lang } from '../lib/i18n';
import type { Region } from '../lib/map-geometry';

/**
 * Props shared by NetworkMap.native.tsx (MapLibre React Native) and NetworkMap.web.tsx (MapLibre
 * GL JS). What they draw comes from lib/map; colours come from the theme, not from props.
 *
 * The live layers are optional props, so callers without live data keep compiling.
 */
export type NetworkMapProps = {
  /** Stations in north-to-south line order; the line is drawn through them in this order. */
  line: NetworkStation[];
  /** The area to show; the map moves when this changes. */
  region: Region;
  selectedCode: string | null;
  /** A station code when its marker is pressed, null when the map itself is pressed. */
  onSelect(code: string | null): void;
  lang: Lang;
  /** The OSM railway track as [lng, lat] pairs; the straight station line is drawn when absent. */
  track?: [number, number][];
  /** Live runs, drawn as dots coloured by status. */
  trains?: RunSummaryDto[];
  /** Active incidents, drawn as pins. */
  incidents?: IncidentSummaryDto[];
  /** `runKey` of the selected train. */
  selectedTrainKey?: string | null;
  selectedIncidentId?: string | null;
  /** A run key when a train dot is pressed. */
  onSelectTrain?(key: string): void;
  onSelectIncident?(id: string): void;
};
