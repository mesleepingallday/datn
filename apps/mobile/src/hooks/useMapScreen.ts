import { type IncidentSummaryDto, type LiveSnapshotDto, type NetworkLineDto, type RunSummaryDto } from '@vr/core';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { regionFor } from '../lib/map-geometry';
import type { MapView } from '../lib/map/camera';
import { initialMapState, mapReducer, selectionOnLine, type MapSelection } from '../lib/map/map-state';
import { lineById, stationOnNetwork } from '../lib/network-lines';
import { useDismiss } from './useDismiss';
import { useTrainPositions } from './useTrainPositions';

export type MapTab = 'map' | 'line';

const NO_RUNS: RunSummaryDto[] = [];

/** What the route's params ask to be selected. */
const placeAsked = (focus?: string, incident?: string): MapSelection | null =>
  focus ? { kind: 'station', id: focus } : incident ? { kind: 'incident', id: incident } : null;

type MapScreenInput = {
  /** `k` is fresh on every "Show on map", so pressing it again for the same station recenters and reselects. */
  params: { focus?: string; k?: string; incident?: string };
  lines: NetworkLineDto[];
  /** The last answer and the local time it came. */
  snapshot: LiveSnapshotDto | undefined;
  receivedMs: number;
  incidents: readonly IncidentSummaryDto[] | undefined;
  /** The tab is showing and the answer is good enough to move the trains by. */
  moving: boolean;
  focused: boolean;
  wide: boolean;
};

/**
 * What the map screen shows and where its camera looks: the chosen line, the selection, the open
 * list, the followed train, and the trains where they are now.
 */
export function useMapScreen({ params, lines, snapshot, receivedMs, incidents, moving, focused, wide }: MapScreenInput) {
  const { focus, k, incident } = params;
  const [state, dispatch] = useReducer(mapReducer, { ...initialMapState, selected: placeAsked(focus, incident) });
  const { selected } = state;
  const [view, setView] = useState<MapTab>('map');
  const runs = snapshot?.runs ?? NO_RUNS;

  // The list of a phone, and the train that went from the map while it was followed.
  const [listOpen, setListOpen] = useState(false);
  const [ended, setEnded] = useState<string | null>(null);
  const endedSeen = useCallback(() => setEnded(null), []);
  const closeList = useCallback(() => setListOpen(false), []);
  useDismiss(listOpen && focused && !wide && view === 'map', closeList);

  // What the camera was last asked to show: a place chosen on this screen, else the place another
  // screen named or the chosen line.
  const [place, setPlace] = useState<MapView | null>(null);
  const [target, setTarget] = useState<{ focus: boolean }>({ focus: true });
  useEffect(() => {
    dispatch({ type: 'open', selected: placeAsked(focus, incident) });
    setTarget({ focus: true });
    setPlace(null);
    setListOpen(false);
    if (focus || incident) setView('map');
  }, [focus, k, incident]);

  const byId = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const pickLine = (line: string | null) => {
    const keepSelection = selectionOnLine(selected, line, lines, runs);
    dispatch({ type: 'line', line, keepSelection });
    // The camera stays on a followed train.
    if (keepSelection && state.following) return;
    // A new object each time: pressing the chosen line again shows it whole again.
    setTarget({ focus: false });
    setPlace(null);
  };
  const select = useCallback((next: MapSelection | null) => {
    dispatch({ type: 'select', selected: next });
    // One thing at a time on a phone.
    setListOpen(false);
  }, []);

  // The place is taken once per target: an incident that changes or ends must not move the camera.
  const [framed, setFramed] = useState<{ target: object; place: { lat: number; lng: number } }>();
  const found = target.focus ? (stationOnNetwork(lines, focus ?? '') ?? incidents?.find((i) => i.id === incident)) : undefined;
  if (found && framed?.target !== target) setFramed({ target, place: { lat: found.lat, lng: found.lng } });
  const focusPlace = framed?.target === target ? framed.place : undefined;
  const area = useMemo<MapView>(() => {
    const shown = state.line === null ? lines : lines.filter((l) => l.id === state.line);
    // The track where there is one: Hải Vân and Phú Yên bulge out beyond the stations.
    const points = shown.flatMap((l) => (l.track.length > 0 ? l.track.map(([lng, lat]) => ({ lat, lng })) : l.stations));
    return { kind: 'fit', region: regionFor(points, focusPlace) };
  }, [lines, state.line, focusPlace, target]);

  const { trains, at: shownAt } = useTrainPositions(snapshot, byId, {
    active: moving && view === 'map' && state.at === null,
    receivedMs,
  });
  const lineTrains = useMemo(
    () => (state.line === null ? trains : trains.filter((t) => lineById(lines, t.run.lineId)?.id === state.line)),
    [trains, lines, state.line],
  );

  // The rows of the list keep these; the trains change every second.
  const latestTrains = useRef(trains);
  latestTrains.current = trains;
  const goTo = useCallback(({ lat, lng }: { lat: number; lng: number }) => setPlace({ kind: 'place', lat, lng }), []);
  const pickTrain = useCallback(
    (key: string) => {
      const train = latestTrains.current.find((p) => p.key === key);
      if (train) goTo(train);
      setEnded(null);
      select({ kind: 'train', id: key });
    },
    [goTo, select],
  );
  const pickStation = useCallback(
    (s: { code: string; lat: number; lng: number }) => {
      goTo(s);
      select({ kind: 'station', id: s.code });
    },
    [goTo, select],
  );
  const pressMap = (next: MapSelection | null) => {
    if (next?.kind === 'train') pickTrain(next.id);
    else if (next === null && listOpen && !wide) closeList();
    else select(next);
  };

  const trainKey = selected?.kind === 'train' ? selected.id : null;
  const train = trainKey === null ? undefined : trains.find((p) => p.key === trainKey);
  const follow = state.following && train ? train : null;
  const setFollow = (on: boolean) => {
    if (on && train) goTo(train);
    dispatch({ type: 'follow', on });
  };
  // Its run is over, or the demo clock was set to another day.
  const lost = state.following && trainKey !== null && snapshot !== undefined && !train;
  useEffect(() => {
    if (!lost) return;
    setEnded(trainKey?.split('@')[0] ?? null);
    dispatch({ type: 'select', selected: null });
  }, [lost, trainKey]);

  return {
    view,
    setView,
    line: state.line,
    pickLine,
    selected,
    select,
    pickTrain,
    pickStation,
    pressMap,
    listOpen,
    setListOpen,
    /** The trains of the chosen line, at `shownAt`. */
    lineTrains,
    shownAt,
    /** The selected train. */
    train,
    follow,
    following: state.following,
    setFollow,
    ended,
    endedSeen,
    camera: place ?? area,
  };
}
