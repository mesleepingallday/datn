import { runKey, type NetworkLineDto, type RunSummaryDto } from '@vr/core';
import { lineById } from '../network-lines';

export type MapSelection = { kind: 'train' | 'station' | 'incident'; id: string };

export type MapState = {
  /** The chosen line's id; null shows every line. */
  line: string | null;
  /** A train by its `runKey`, a station by its code, an incident by its id. */
  selected: MapSelection | null;
  /** The camera stays on the selected train. */
  following: boolean;
  /** The moment shown; null is now. */
  at: Date | null;
};

export type MapAction =
  /** `keepSelection`: see `selectionOnLine`. */
  | { type: 'line'; line: string | null; keepSelection: boolean }
  | { type: 'select'; selected: MapSelection | null }
  /** Another screen opens the map as it is now, on a place or with none. */
  | { type: 'open'; selected: MapSelection | null }
  | { type: 'follow'; on: boolean }
  | { type: 'at'; at: Date | null };

export const initialMapState: MapState = { line: null, selected: null, following: false, at: null };

export function mapReducer(state: MapState, action: MapAction): MapState {
  switch (action.type) {
    case 'line':
      return action.keepSelection
        ? { ...state, line: action.line }
        : { ...state, line: action.line, selected: null, following: false };
    case 'select': {
      const { selected } = action;
      const same = selected?.kind === state.selected?.kind && selected?.id === state.selected?.id;
      return same ? state : { ...state, selected, following: false };
    }
    case 'open':
      return { ...state, line: null, selected: action.selected, following: false, at: null };
    case 'follow':
      return { ...state, following: action.on && state.selected?.kind === 'train' };
    case 'at':
      return action.at?.getTime() === state.at?.getTime() ? state : { ...state, at: action.at };
  }
}

/** Whether what is selected still shows once `line` is chosen. Incidents show with every line. */
export function selectionOnLine(
  selected: MapSelection | null,
  line: string | null,
  lines: readonly NetworkLineDto[],
  runs: readonly RunSummaryDto[],
): boolean {
  if (!selected || line === null || selected.kind === 'incident') return true;
  if (selected.kind === 'station') return !!lineById(lines, line)?.stations.some((s) => s.code === selected.id);
  const run = runs.find((r) => runKey(r.trainCode, r.serviceDate) === selected.id);
  return !!run && lineById(lines, run.lineId)?.id === line;
}
