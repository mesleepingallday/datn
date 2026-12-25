import { runKey, type NetworkLineDto, type RunSummaryDto } from '@vr/core';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { regionFor } from '../lib/map-geometry';
import type { MapView } from '../lib/map/camera';
import { initialMapState, mapReducer, selectionOnLine, type MapSelection } from '../lib/map/map-state';
import { canAsk, hasCome, isForecast } from '../lib/map/time-slider';
import type { TrainSort } from '../lib/map/train-list';
import { lineById, stationOnNetwork } from '../lib/network-lines';
import { useLiveStatus } from '../state/live';
import { useDismiss } from './useDismiss';
import { useMapLive } from './useMapLive';
import { useTrainPositions } from './useTrainPositions';

export type MapTab = 'map' | 'line';

const NO_RUNS: RunSummaryDto[] = [];

/** How often to look whether the server still answers for the chosen moment, or that moment has come. */
const RANGE_CHECK_MS = 5000;

/** What the route's params ask to be selected. */
const placeAsked = (focus?: string, incident?: string): MapSelection | null =>
  focus ? { kind: 'station', id: focus } : incident ? { kind: 'incident', id: incident } : null;

type MapScreenInput = {
  /** `k` is fresh on every "Show on map", so pressing it again for the same station recenters and reselects. */
  params: { focus?: string; k?: string; incident?: string };
  lines: NetworkLineDto[];
  /** The tab is the one shown, and the app is in front. */
  focused: boolean;
  appActive: boolean;
  /** Whether this tab is still the chosen one while a page over it is shown. */
  isChosenTab: boolean;
  wide: boolean;
};

/**
 * What the map screen shows and where its camera looks: the chosen line, the selection, the open
 * list, the followed train, and the trains where they are now, or at the moment chosen on the slider.
 */
export function useMapScreen({ params, lines, focused, appActive, isChosenTab, wide }: MapScreenInput) {
  const { focus, k, incident } = params;
  const [state, dispatch] = useReducer(mapReducer, { ...initialMapState, selected: placeAsked(focus, incident) });
  const { selected, at } = state;
  const showing = focused && appActive;
  const live = useMapLive(at, showing);
  const { snapshot, incidents } = live;
  const [view, setView] = useState<MapTab>('map');
  const runs = snapshot?.runs ?? NO_RUNS;

  // The list of a phone, and the train that went from the map while it was followed.
  const [listOpen, setListOpen] = useState(false);
  const [ended, setEnded] = useState<string | null>(null);
  const endedSeen = useCallback(() => setEnded(null), []);
  const closeList = useCallback(() => setListOpen(false), []);
  const [sort, setSort] = useState<TrainSort>('code');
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

  // The chosen moment, and on a phone whether the slider is open. It is the map's own: on another
  // tab, or in the view of one line, it is now again; not on the way back from a train's page.
  const [timeOpen, setTimeOpen] = useState(false);
  const setAt = useCallback((next: Date | null) => dispatch({ type: 'at', at: next }), []);
  const onMap = focused && view === 'map';
  useEffect(() => {
    if (onMap || (view === 'map' && isChosenTab)) return;
    setAt(null);
    setTimeOpen(false);
  }, [onMap, view, isChosenTab, setAt]);
  const { serverNow, subscribeEpoch } = useLiveStatus();
  const latestRefetch = useRef(live.refetch);
  latestRefetch.current = live.refetch;
  const snapshotAt = snapshot ? Date.parse(snapshot.at) : null;
  useEffect(() => subscribeEpoch(() => setAt(null)), [subscribeEpoch, setAt]);
  useEffect(() => {
    if (!at || !showing) return;
    if (!canAsk(at, serverNow())) return setAt(null);
    // Asking waits for the timer: each answer runs this again, and a device's clock may be ahead.
    const timer = setInterval(() => {
      const now = serverNow();
      if (!canAsk(at, now)) setAt(null);
      else if (snapshot && snapshotAt === at.getTime() && hasCome(snapshot, now)) latestRefetch.current();
    }, RANGE_CHECK_MS);
    return () => clearInterval(timer);
  }, [at, showing, serverNow, setAt, snapshot, snapshotAt]);
  useEffect(() => {
    if (live.outOfRange) setAt(null);
  }, [live.outOfRange, setAt]);
  const retry = () => (at && !canAsk(at, serverNow()) ? setAt(null) : live.refetch());

  const byId = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  // The selected train as it last ran: at a chosen moment it may not, and its line is still known.
  const lastRun = useRef<RunSummaryDto | null>(null);
  const pickLine = (line: string | null) => {
    const known = at && lastRun.current ? [...runs, lastRun.current] : runs;
    const keepSelection = selectionOnLine(selected, line, lines, known);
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
    active: live.moving && view === 'map',
    receivedMs: live.receivedMs,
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
  if (train) lastRun.current = train.run;
  const follow = state.following && train ? train : null;
  const setFollow = (on: boolean) => {
    if (on && train) goTo(train);
    dispatch({ type: 'follow', on });
  };
  // Its run is over, or the demo clock was set to another day. Read from the answer itself: `trains`
  // are a moment behind it on the way back to now. At a chosen moment a train may well not run.
  const lost =
    state.following &&
    at === null &&
    !live.waiting &&
    snapshot !== undefined &&
    !runs.some((r) => runKey(r.trainCode, r.serviceDate) === trainKey);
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
    sort,
    setSort,
    /** The chosen moment, null for now. */
    at,
    setAt,
    timeOpen,
    setTimeOpen,
    live,
    retry,
    /** What is shown is worked out for a moment to come. */
    forecast: snapshot !== undefined && isForecast(snapshot),
    /** The trains of the chosen line, at `shownAt`. */
    lineTrains,
    shownAt,
    /** The selected train. */
    train,
    /** The key of the selected train when it does not run at the chosen moment. */
    absent: at && !train ? trainKey : null,
    follow,
    following: state.following,
    setFollow,
    ended,
    endedSeen,
    camera: place ?? area,
  };
}
