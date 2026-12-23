import { runKey, type NetworkLineDto, type RunSummaryDto } from '@vr/core';
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { Map as MapIcon, Route } from 'lucide-react-native';
import { useEffect, useLayoutEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import NetworkMap from '../../src/components/NetworkMap';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { LineChips } from '../../src/components/line/LineChips';
import { LineDiagram } from '../../src/components/line/LineDiagram';
import { IncidentSheet, TrainSheet } from '../../src/components/live/MapLiveSheet';
import { StationSheet } from '../../src/components/station/StationSheet';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { Segmented } from '../../src/components/ui/segmented';
import { useAppActive } from '../../src/hooks/useAppActive';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { useFreshOnReturn } from '../../src/hooks/useFreshOnReturn';
import { useTrainPositions } from '../../src/hooks/useTrainPositions';
import { regionFor } from '../../src/lib/map-geometry';
import { initialMapState, mapReducer, selectionOnLine, type MapSelection } from '../../src/lib/map/map-state';
import { lineById, lineOfStation, stationOnNetwork } from '../../src/lib/network-lines';
import { useIncidents, useLive, useNetwork } from '../../src/state/queries';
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

function SheetSlot({ wide, children }: { wide: boolean; children: ReactNode }) {
  return (
    <View
      pointerEvents="box-none"
      style={{ zIndex: 1000 }}
      className={wide ? 'absolute left-4 top-16 w-[360px]' : 'absolute bottom-0 left-0 right-0'}
    >
      {children}
    </View>
  );
}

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

  // What the camera was last asked to show: the place another screen named, or the chosen line.
  const [target, setTarget] = useState<{ focus: boolean }>({ focus: true });
  useEffect(() => {
    dispatch({ type: 'open', selected: placeAsked(focus, incident) });
    setTarget({ focus: true });
    if (focus || incident) setView('map');
  }, [focus, k, incident]);

  const lines = network.data?.lines ?? NO_LINES;
  const byId = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const pickLine = (line: string | null) => {
    dispatch({ type: 'line', line, keepSelection: selectionOnLine(selected, line, lines, runs) });
    // A new object each time: pressing the chosen line again shows it whole again.
    setTarget({ focus: false });
  };
  const select = (next: MapSelection | null) => dispatch({ type: 'select', selected: next });

  // The place is taken once per target: an incident that changes or ends must not move the camera.
  const [framed, setFramed] = useState<{ target: object; place: { lat: number; lng: number } }>();
  const found = target.focus ? (stationOnNetwork(lines, focus ?? '') ?? incidents?.find((i) => i.id === incident)) : undefined;
  if (found && framed?.target !== target) setFramed({ target, place: { lat: found.lat, lng: found.lng } });
  const focusPlace = framed?.target === target ? framed.place : undefined;
  const region = useMemo(() => {
    const shown = state.line === null ? lines : lines.filter((l) => l.id === state.line);
    // The track where there is one: Hải Vân and Phú Yên bulge out beyond the stations.
    const points = shown.flatMap((l) => (l.track.length > 0 ? l.track.map(([lng, lat]) => ({ lat, lng })) : l.stations));
    return regionFor(points, focusPlace);
  }, [lines, state.line, focusPlace, target]);

  const trains = useTrainPositions(live.data, byId, {
    active: showing && !waiting && view === 'map' && state.at === null,
    receivedMs: live.dataUpdatedAt,
  });
  const lineTrains = useMemo(
    () => (state.line === null ? trains : trains.filter((t) => lineById(lines, t.run.lineId)?.id === state.line)),
    [trains, lines, state.line],
  );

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

  const run = selected?.kind === 'train' ? runs.find((r) => runKey(r.trainCode, r.serviceDate) === selected.id) : undefined;
  const pickedIncident = selected?.kind === 'incident' ? incidents?.find((i) => i.id === selected.id) : undefined;
  const placement = wide ? 'panel' : 'sheet';
  const sheet = run ? (
    <TrainSheet run={run} placement={placement} onClose={close} />
  ) : pickedIncident ? (
    <IncidentSheet incident={pickedIncident} placement={placement} onClose={close} />
  ) : station ? (
    <StationSheet station={station} showKm={showKm} placement={placement} onClose={close} />
  ) : null;

  return (
    <Screen>
      {segmented}
      <View className="flex-1">
        {view === 'map' ? (
          // Its own stacking context, so the map's controls stay under the sheet.
          <View className="flex-1" style={{ zIndex: 0 }}>
            <NetworkMap
              lines={lines}
              lineId={state.line}
              mainTrack={network.data.track}
              region={region}
              lang={lang}
              trains={lineTrains}
              incidents={incidents}
              selected={selected}
              onSelect={select}
            />
            <LineChips
              className="absolute left-0 right-0 top-1"
              floating
              lines={lines}
              value={state.line}
              onChange={pickLine}
              onAll={() => pickLine(null)}
            />
          </View>
        ) : (
          <ScrollView
            contentContainerClassName={contentClassName()}
            contentContainerStyle={{ paddingBottom: station && !wide ? SHEET_ROOM : 96 }}
          >
            {diagram}
          </ScrollView>
        )}
        {sheet ? <SheetSlot wide={wide}>{sheet}</SheetSlot> : null}
      </View>
    </Screen>
  );
}
