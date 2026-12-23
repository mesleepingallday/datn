import { runKey, type NetworkLineDto, type RunSummaryDto } from '@vr/core';
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { Map as MapIcon, Route } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import NetworkMap from '../../src/components/NetworkMap';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { LineChips } from '../../src/components/line/LineChips';
import { LineDiagram } from '../../src/components/line/LineDiagram';
import { IncidentSheet } from '../../src/components/live/MapLiveSheet';
import { FollowPill } from '../../src/components/map/FollowPill';
import { COLUMN_WIDTH, MapBottom, MapColumn } from '../../src/components/map/MapPanel';
import { TrainCard } from '../../src/components/map/TrainCard';
import { TrainPanel, type LiveState } from '../../src/components/map/TrainPanel';
import { StationSheet } from '../../src/components/station/StationSheet';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { Segmented } from '../../src/components/ui/segmented';
import { useAppActive } from '../../src/hooks/useAppActive';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { useDismiss } from '../../src/hooks/useDismiss';
import { useFreshOnReturn } from '../../src/hooks/useFreshOnReturn';
import { useTrainPositions } from '../../src/hooks/useTrainPositions';
import { localName } from '../../src/lib/i18n';
import { regionFor } from '../../src/lib/map-geometry';
import type { MapRoom, MapView } from '../../src/lib/map/camera';
import { initialMapState, mapReducer, selectionOnLine, type MapSelection } from '../../src/lib/map/map-state';
import { readAt } from '../../src/lib/map/positions';
import { lineById, lineOfStation, stationOnNetwork } from '../../src/lib/network-lines';
import { useFabLift, useFabShift } from '../../src/state/fab-lift';
import { useIncidents, useLive, useNetwork, useStationIndex } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

type View_ = 'map' | 'line';

const NO_LINES: NetworkLineDto[] = [];
const NO_RUNS: RunSummaryDto[] = [];

/** How often the trains and incidents are asked for. */
const POLL_MS = 10_000;

/** What the route's params ask to be selected. */
const placeAsked = (focus?: string, incident?: string): MapSelection | null =>
  focus ? { kind: 'station', id: focus } : incident ? { kind: 'incident', id: incident } : null;

/** Room under the line diagram's last row for the docked station sheet. */
const SHEET_ROOM = 220;

/** A measured height, whole, so that a fraction of a pixel does not count as a change. */
const heightOf = (use: (px: number) => void) => (e: LayoutChangeEvent) => use(Math.round(e.nativeEvent.layout.height));

export default function MapScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const navigation = useNavigation();
  const wide = useBreakpoint() === 'expanded';
  // `k` is fresh on every "Show on map", so pressing it again for the same station recenters and reselects.
  const { focus, k, incident } = useLocalSearchParams<{ focus?: string; k?: string; incident?: string }>();
  const network = useNetwork();
  const [state, dispatch] = useReducer(mapReducer, { ...initialMapState, selected: placeAsked(focus, incident) });
  const { selected } = state;
  const [view, setView] = useState<View_>('map');
  // Poll and move the trains only while this tab is showing; the previous data stays on screen if a refetch fails.
  const focused = useIsFocused();
  const appActive = useAppActive();
  const showing = focused && appActive;
  const poll = showing ? POLL_MS : false;
  const live = useLive({ refetchInterval: poll });
  const activeIncidents = useIncidents(true, { refetchInterval: poll });
  // Back after a while, the trains stand still until the new answer comes.
  const waiting = useFreshOnReturn(live, showing, POLL_MS);
  useFreshOnReturn(activeIncidents, showing, POLL_MS);
  const runs = live.data?.runs ?? NO_RUNS;
  const incidents = activeIncidents.data ?? live.data?.incidents;

  // The segmented control takes the header's place.
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // The list of a phone, and the train whose run ended while the map followed it.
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

  const lines = network.data?.lines ?? NO_LINES;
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

  const { trains, at: shownAt } = useTrainPositions(live.data, byId, {
    active: showing && !waiting && view === 'map' && state.at === null,
    receivedMs: live.dataUpdatedAt,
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
  // A followed train that is no longer on the line has finished its run.
  const lost = state.following && trainKey !== null && live.data !== undefined && !train;
  useEffect(() => {
    if (!lost) return;
    setEnded(trainKey?.split('@')[0] ?? null);
    dispatch({ type: 'select', selected: null });
  }, [lost, trainKey]);

  const index = useStationIndex();
  const nameOf = useCallback(
    (code: string) => {
      const s = index.get(code);
      return s ? localName(s, lang) : code;
    },
    [index, lang],
  );

  // What covers the map: the chips at the top and, on a phone, the bar, the list or a card.
  const [mapHeight, setMapHeight] = useState(0);
  // Null until measured: a network of one line has no chips.
  const [chipsHeight, setChipsHeight] = useState<number | null>(null);
  const [bottomHeight, setBottomHeight] = useState(0);
  const [slotHeight, setSlotHeight] = useState(0);
  const covered = wide ? 0 : bottomHeight;
  const room = useMemo<MapRoom>(() => ({ height: mapHeight, top: (chipsHeight ?? 0) + 4, bottom: covered }), [mapHeight, chipsHeight, covered]);
  const measured = mapHeight > 0 && chipsHeight !== null && (wide || bottomHeight > 0);
  useFabLift(view === 'map' ? covered : 0);
  useFabShift(view === 'map' && wide ? COLUMN_WIDTH : 0);

  const segmented = (
    <View className={contentClassName()}>
      <Segmented
        className="my-2"
        accessibilityLabel={t('map.viewLabel')}
        value={view}
        onChange={setView}
        options={[
          { value: 'map', label: t('map.viewMap'), icon: MapIcon },
          { value: 'line', label: t('map.viewLine'), icon: Route },
        ]}
      />
    </View>
  );

  if (network.isError)
    return (
      <Screen>
        {segmented}
        <ErrorView error={network.error} onRetry={() => void network.refetch()} />
      </Screen>
    );
  if (!network.data)
    return (
      <Screen>
        {segmented}
        <LoadingView />
      </Screen>
    );

  // The diagram shows one line: the chosen one, else the first (North–South).
  const chosenLine = lineById(lines, state.line ?? undefined);
  const diagramLine = chosenLine ?? lines[0];
  const stationCode = selected?.kind === 'station' ? selected.id : '';
  const stationLine = view === 'line' ? diagramLine : state.line === null ? lineOfStation(lines, stationCode) : chosenLine;
  const station = stationLine?.stations.find((s) => s.code === stationCode);
  const showKm = stationLine?.kmMarkers ?? true;
  const close = () => select(null);
  const diagram = diagramLine ? (
    <>
      <LineChips className="pb-2" lines={lines} value={diagramLine.id} onChange={pickLine} />
      <LineDiagram line={diagramLine} selected={station?.code} onPick={(code) => select({ kind: 'station', id: code })} />
    </>
  ) : null;

  if (view === 'line' && wide) {
    // Wide line view: the panel gets its own column instead of covering the diagram.
    return (
      <Screen>
        {segmented}
        <View className="flex-1 flex-row">
          <View className="w-[392px] p-4">
            {station ? (
              <StationSheet station={station} showKm={showKm} placement="panel" onClose={close} />
            ) : null}
          </View>
          <ScrollView className="flex-1" contentContainerClassName="w-full max-w-[560px] px-5" contentContainerStyle={{ paddingBottom: 96 }}>
            {diagram}
          </ScrollView>
        </View>
      </Screen>
    );
  }

  const pickedIncident = selected?.kind === 'incident' ? incidents?.find((i) => i.id === selected.id) : undefined;
  const placement = wide ? 'panel' : 'sheet';
  const card =
    train && shownAt && live.data ? (
      <TrainCard
        run={train.run}
        at={shownAt}
        readAt={readAt(live.data)}
        line={lineById(lines, train.run.lineId)}
        nameOf={nameOf}
        following={state.following}
        onFollow={setFollow}
        placement={placement}
        onClose={close}
      />
    ) : pickedIncident ? (
      <IncidentSheet incident={pickedIncident} placement={placement} onClose={close} />
    ) : station ? (
      <StationSheet station={station} showKm={showKm} placement={placement} onClose={close} />
    ) : null;

  if (view === 'line')
    return (
      <Screen>
        {segmented}
        <View className="flex-1">
          <ScrollView contentContainerClassName={contentClassName()} contentContainerStyle={{ paddingBottom: station ? SHEET_ROOM : 96 }}>
            {diagram}
          </ScrollView>
          {card ? <View className="absolute bottom-0 left-0 right-0">{card}</View> : null}
        </View>
      </Screen>
    );

  const liveState: LiveState = live.data ? 'ready' : live.isError ? 'failed' : 'loading';
  const count =
    liveState === 'loading'
      ? t('map.trainsLoading')
      : liveState === 'failed'
        ? t('map.trainsFailed')
        : lineTrains.length > 0
          ? t('map.trainsRunning', { count: lineTrains.length })
          : t('map.noTrainsRunning');
  const list =
    wide || listOpen ? (
      <TrainPanel
        trains={lineTrains}
        at={shownAt}
        live={liveState}
        onRetry={() => void live.refetch()}
        lines={lines}
        line={chosenLine && state.line !== null ? chosenLine : null}
        nameOf={nameOf}
        selected={selected}
        onTrain={pickTrain}
        onStation={pickStation}
      />
    ) : null;

  return (
    <Screen>
      {segmented}
      <View className="flex-1 flex-row">
        <View className="flex-1 overflow-hidden" onLayout={heightOf(setMapHeight)}>
          {/* Its own stacking context, so the map's controls stay under the list and the cards. */}
          <View className="flex-1" style={{ zIndex: 0 }}>
            {measured ? (
              <NetworkMap
                lines={lines}
                lineId={state.line}
                mainTrack={network.data.track}
                view={place ?? area}
                room={room}
                follow={follow}
                onPan={() => dispatch({ type: 'follow', on: false })}
                lang={lang}
                trains={lineTrains}
                incidents={incidents}
                selected={selected}
                onSelect={pressMap}
              />
            ) : null}
            <View pointerEvents="box-none" className="absolute left-0 right-0 top-1" onLayout={heightOf(setChipsHeight)}>
              <LineChips floating lines={lines} value={state.line} onChange={pickLine} onAll={() => pickLine(null)} />
            </View>
            <FollowPill
              code={follow?.run.trainCode ?? null}
              ended={ended}
              onStop={() => setFollow(false)}
              onEndedSeen={endedSeen}
              top={Math.max(64, room.top)}
            />
          </View>
          {wide ? null : (
            <MapBottom
              mapHeight={mapHeight}
              slotHeight={slotHeight}
              onSlotHeight={setSlotHeight}
              onHeight={setBottomHeight}
              count={count}
              open={listOpen}
              onOpen={setListOpen}
              list={list}
              card={card}
            />
          )}
        </View>
        {wide ? <MapColumn count={count} list={list} card={card} /> : null}
      </View>
    </Screen>
  );
}
