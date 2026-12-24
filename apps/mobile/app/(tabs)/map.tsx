import { parseRunKey, type NetworkLineDto } from '@vr/core';
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { Map as MapIcon, Route } from 'lucide-react-native';
import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import NetworkMap from '../../src/components/NetworkMap';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { LineChips } from '../../src/components/line/LineChips';
import { LineDiagram } from '../../src/components/line/LineDiagram';
import { IncidentSheet } from '../../src/components/live/MapLiveSheet';
import { EstimateNote } from '../../src/components/map/EstimateNote';
import { FollowPill } from '../../src/components/map/FollowPill';
import { COLUMN_WIDTH, MapBottom, MapColumn } from '../../src/components/map/MapPanel';
import { SlotCard, TimeRows, TimeStrip } from '../../src/components/map/TimeBar';
import { AbsentCard, TrainCard } from '../../src/components/map/TrainCard';
import { TrainPanel } from '../../src/components/map/TrainPanel';
import { StationSheet } from '../../src/components/station/StationSheet';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { Segmented } from '../../src/components/ui/segmented';
import { useAppActive } from '../../src/hooks/useAppActive';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { useMapScreen } from '../../src/hooks/useMapScreen';
import { localName } from '../../src/lib/i18n';
import { vnTime } from '../../src/lib/live-format';
import type { MapRoom } from '../../src/lib/map/camera';
import { readAt } from '../../src/lib/map/positions';
import { timetableDateOf } from '../../src/lib/map/timetable-date';
import { heightOf } from '../../src/lib/measured';
import { lineById, lineOfStation } from '../../src/lib/network-lines';
import { useFabLift, useFabShift } from '../../src/state/fab-lift';
import { useLiveStatus } from '../../src/state/live';
import { useNetwork, useStationIndex } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

const NO_LINES: NetworkLineDto[] = [];

/** Room under the line diagram's last row for the docked station sheet. */
const SHEET_ROOM = 220;

export default function MapScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const navigation = useNavigation();
  const wide = useBreakpoint() === 'expanded';
  const params = useLocalSearchParams<{ focus?: string; k?: string; incident?: string }>();
  const network = useNetwork();
  const focused = useIsFocused();
  const appActive = useAppActive();
  // Not the focus: a page over the tabs takes that, and can choose another tab as it closes.
  const isChosenTab = useSyncExternalStore(
    useCallback((changed) => navigation.addListener('state', changed), [navigation]),
    () => {
      const tabs = navigation.getState();
      return tabs?.routes[tabs.index ?? 0]?.name === 'map';
    },
    () => true,
  );

  // The segmented control takes the header's place.
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const lines = network.data?.lines ?? NO_LINES;
  const screen = useMapScreen({ params, lines, focused, appActive, isChosenTab, wide });
  const { view, line, selected, select, pickLine, listOpen, lineTrains, shownAt, train, follow, at, live, retry, forecast } = screen;
  const { snapshot, incidents, state: liveState } = live;
  const stale = liveState === 'stale' && shownAt ? { at: shownAt, onRetry: retry } : null;
  // Until the server's clock is known the slider would stand for the hours of the device's.
  const synced = useLiveStatus().epoch !== null;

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
  const [stripHeight, setStripHeight] = useState(0);
  const covered = wide ? stripHeight : bottomHeight;
  const room = useMemo<MapRoom>(() => ({ height: mapHeight, top: (chipsHeight ?? 0) + 4, bottom: covered }), [mapHeight, chipsHeight, covered]);
  const measured = mapHeight > 0 && chipsHeight !== null && covered > 0;
  useFabLift(view === 'map' ? covered : 0);
  useFabShift(view === 'map' && wide ? COLUMN_WIDTH : 0);

  const segmented = (
    <View className={contentClassName()}>
      <Segmented
        className="my-2"
        accessibilityLabel={t('map.viewLabel')}
        value={view}
        onChange={screen.setView}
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
  const chosenLine = lineById(lines, line ?? undefined);
  const diagramLine = chosenLine ?? lines[0];
  const stationCode = selected?.kind === 'station' ? selected.id : '';
  const stationLine = view === 'line' ? diagramLine : line === null ? lineOfStation(lines, stationCode) : chosenLine;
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
  const openTime = synced && view === 'map' && !at && !screen.timeOpen ? () => screen.setTimeOpen(true) : undefined;
  const absent = screen.absent === null ? null : parseRunKey(screen.absent);
  const placement = wide ? 'panel' : 'sheet';
  const card =
    train && shownAt && snapshot ? (
      <TrainCard
        run={train.run}
        at={shownAt}
        readAt={readAt(snapshot)}
        line={lineById(lines, train.run.lineId)}
        nameOf={nameOf}
        stale={stale}
        forecast={forecast}
        following={screen.following}
        onFollow={view === 'map' ? screen.setFollow : undefined}
        onTime={wide ? undefined : openTime}
        placement={placement}
        onClose={close}
      />
    ) : absent && shownAt ? (
      <AbsentCard
        code={absent.trainCode}
        serviceDate={absent.serviceDate}
        at={shownAt}
        following={screen.following}
        onStopFollow={() => screen.setFollow(false)}
        placement={placement}
        onClose={close}
      />
    ) : pickedIncident ? (
      <IncidentSheet incident={pickedIncident} forecast={forecast} placement={placement} onClose={close} />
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

  const count =
    liveState === 'loading'
      ? t('map.trainsLoading')
      : liveState === 'failed'
        ? t('map.trainsFailed')
        : at && shownAt
          ? lineTrains.length > 0
            ? t('map.trainsRunningAt', { count: lineTrains.length, time: vnTime(shownAt.toISOString()) })
            : t('map.noTrainsRunningAt', { time: vnTime(shownAt.toISOString()) })
          : lineTrains.length > 0
            ? t('map.trainsRunning', { count: lineTrains.length })
            : t('map.noTrainsRunning');
  const timetableDate = timetableDateOf(lines, line);
  const time = { at, phase: live.phase, shownAt, onChange: screen.setAt, onRetry: retry };
  // The label is there as long as the map is not at now; the slider when it is open and there is room.
  const timeRows =
    synced && (at || (screen.timeOpen && !listOpen)) ? (
      <TimeRows {...time} open={screen.timeOpen && !listOpen} onOpen={listOpen ? undefined : screen.setTimeOpen} />
    ) : null;
  const list =
    wide || listOpen ? (
      <TrainPanel
        trains={lineTrains}
        at={shownAt}
        live={liveState}
        stale={stale}
        onRetry={retry}
        travelling={at !== null}
        forecast={forecast}
        sort={screen.sort}
        onSort={screen.setSort}
        lines={lines}
        line={chosenLine && line !== null ? chosenLine : null}
        nameOf={nameOf}
        selected={selected}
        onTrain={screen.pickTrain}
        onStation={screen.pickStation}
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
                lineId={line}
                mainTrack={network.data.track}
                view={screen.camera}
                room={room}
                follow={follow}
                onPan={() => screen.setFollow(false)}
                lang={lang}
                trains={lineTrains}
                incidents={incidents}
                selected={selected}
                onSelect={screen.pressMap}
              />
            ) : null}
            <View pointerEvents="box-none" className="absolute left-0 right-0 top-1" onLayout={heightOf(setChipsHeight)}>
              <LineChips floating lines={lines} value={line} onChange={pickLine} onAll={() => pickLine(null)} />
            </View>
            <FollowPill
              code={screen.following && selected ? (parseRunKey(selected.id)?.trainCode ?? null) : null}
              ended={screen.ended}
              onStop={() => screen.setFollow(false)}
              onEndedSeen={screen.endedSeen}
              top={Math.max(64, room.top)}
            />
          </View>
          {wide ? (
            // What stands under the map in a wide window; the chat button and the credits are above it.
            <View className="absolute bottom-0 left-0 right-0 min-h-14 bg-surface" style={{ zIndex: 1000 }} onLayout={heightOf(setStripHeight)}>
              {synced ? <TimeStrip {...time} /> : null}
              <EstimateNote timetableDate={timetableDate} className="px-4 pb-2" />
            </View>
          ) : (
            <MapBottom
              mapHeight={mapHeight}
              slotHeight={slotHeight}
              onSlotHeight={setSlotHeight}
              onHeight={setBottomHeight}
              aboveBar={
                <SlotCard>
                  {timeRows}
                  <EstimateNote timetableDate={timetableDate} className="py-1.5" />
                </SlotCard>
              }
              count={count}
              stale={train ? null : stale}
              open={listOpen}
              onOpen={screen.setListOpen}
              onTime={openTime}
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
