import { MAIN_LINE_ID, runKey, type NetworkLineDto } from '@vr/core';
import { useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { Map as MapIcon, Route } from 'lucide-react-native';
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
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
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { regionFor } from '../../src/lib/map-geometry';
import { lineById, lineOfStation, stationOnNetwork } from '../../src/lib/network-lines';
import { useIncidents, useLive, useNetwork } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

type View_ = 'map' | 'line';

const NO_LINES: NetworkLineDto[] = [];

/** Room under the line diagram's last row for the docked station sheet. */
const SHEET_ROOM = 220;

function SheetSlot({ wide, children }: { wide: boolean; children: ReactNode }) {
  return (
    <View
      pointerEvents="box-none"
      style={{ zIndex: 1000 }}
      className={wide ? 'absolute left-4 top-4 w-[360px]' : 'absolute bottom-0 left-0 right-0'}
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
  // Poll only while this tab is showing; the previous data stays on screen if a refetch fails.
  const focused = useIsFocused();
  const poll = focused ? 10_000 : false;
  const live = useLive({ refetchInterval: poll });
  const activeIncidents = useIncidents(true, { refetchInterval: poll });
  const runs = live.data?.runs;
  const incidents = activeIncidents.data ?? live.data?.incidents;
  const [selectedTrain, setSelectedTrain] = useState<string | null>(null);
  const [selectedIncident, setSelectedIncident] = useState<string | null>(incident ?? null);
  const [selectedCode, setSelectedCode] = useState<string | null>(focus ?? null);
  const [view, setView] = useState<View_>('map');
  // The line whose diagram is shown; the map itself draws the main line.
  const [lineId, setLineId] = useState(MAIN_LINE_ID);

  // The segmented control takes the header's place.
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  useEffect(() => {
    setSelectedCode(focus ?? null);
    setSelectedTrain(null);
    setSelectedIncident(incident ?? null);
    if (focus || incident) setView('map');
  }, [focus, k, incident]);

  const selectStation = (code: string | null) => {
    setSelectedCode(code);
    if (code) {
      setSelectedTrain(null);
      setSelectedIncident(null);
    }
  };
  const selectTrain = (key: string) => {
    setSelectedTrain(key);
    setSelectedCode(null);
    setSelectedIncident(null);
  };
  const selectIncident = (id: string) => {
    setSelectedIncident(id);
    setSelectedCode(null);
    setSelectedTrain(null);
  };
  const clearAll = () => {
    setSelectedCode(null);
    setSelectedTrain(null);
    setSelectedIncident(null);
  };

  const line = network.data?.line;
  const lines = network.data?.lines ?? NO_LINES;
  const focusStation = stationOnNetwork(lines, focus ?? '') ?? incidents?.find((i) => i.id === incident);
  // k is a dependency on purpose: a new region object makes the map move again.
  const region = useMemo(() => regionFor(line ?? [], focusStation), [line, focusStation, k]);
  // A station the drawn line does not have still gets its marker while it is selected.
  const markers = useMemo(() => {
    const off = line?.some((s) => s.code === selectedCode) ? undefined : stationOnNetwork(lines, selectedCode ?? '');
    return off ? [...(line ?? []), off] : (line ?? []);
  }, [line, lines, selectedCode]);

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
  if (!line)
    return (
      <Screen>
        {segmented}
        <LoadingView />
      </Screen>
    );

  const diagramLine = lineById(lines, lineId) ?? lines[0];
  const selectedLine = view === 'line' ? diagramLine : lineOfStation(lines, selectedCode ?? '');
  const selected = selectedLine?.stations.find((s) => s.code === selectedCode);
  const showKm = selectedLine?.kmMarkers ?? true;
  const diagram = diagramLine ? (
    <>
      <LineChips className="pb-2" lines={lines} value={diagramLine.id} onChange={setLineId} />
      <LineDiagram line={diagramLine} selected={selectedCode ?? undefined} onPick={setSelectedCode} />
    </>
  ) : null;

  if (view === 'line' && wide) {
    // Wide line view: the panel gets its own column instead of covering the diagram.
    return (
      <Screen>
        {segmented}
        <View className="flex-1 flex-row">
          <View className="w-[392px] p-4">
            {selected ? (
              <StationSheet station={selected} showKm={showKm} placement="panel" onClose={() => setSelectedCode(null)} />
            ) : null}
          </View>
          <ScrollView className="flex-1" contentContainerClassName="w-full max-w-[560px] px-5" contentContainerStyle={{ paddingBottom: 96 }}>
            {diagram}
          </ScrollView>
        </View>
      </Screen>
    );
  }

  const selectedRun = runs?.find((r) => runKey(r.trainCode, r.serviceDate) === selectedTrain);
  const selectedInc = incidents?.find((i) => i.id === selectedIncident);
  const placement = wide ? 'panel' : 'sheet';
  const sheet = selectedRun ? (
    <SheetSlot wide={wide}>
      <TrainSheet run={selectedRun} placement={placement} onClose={() => setSelectedTrain(null)} />
    </SheetSlot>
  ) : selectedInc ? (
    <SheetSlot wide={wide}>
      <IncidentSheet incident={selectedInc} placement={placement} onClose={() => setSelectedIncident(null)} />
    </SheetSlot>
  ) : selected ? (
    <View
      pointerEvents="box-none"
      style={{ zIndex: 1000 }}
      className={wide ? 'absolute left-4 top-4 w-[360px]' : 'absolute bottom-0 left-0 right-0'}
    >
      <StationSheet station={selected} showKm={showKm} placement={wide ? 'panel' : 'sheet'} onClose={() => setSelectedCode(null)} />
    </View>
  ) : null;

  return (
    <Screen>
      {segmented}
      <View className="flex-1">
        {view === 'map' ? (
          // Its own stacking context, so leaflet's high z-index panes stay under the sheet.
          <View className="flex-1" style={{ zIndex: 0 }}>
            <NetworkMap
              line={markers}
              region={region}
              selectedCode={selectedCode}
              onSelect={(code) => (code ? selectStation(code) : clearAll())}
              lang={lang}
              track={network.data?.track}
              trains={runs}
              incidents={incidents}
              selectedTrainKey={selectedTrain}
              selectedIncidentId={selectedIncident}
              onSelectTrain={selectTrain}
              onSelectIncident={selectIncident}
            />
          </View>
        ) : (
          <ScrollView
            contentContainerClassName={contentClassName()}
            contentContainerStyle={{ paddingBottom: selected && !wide ? SHEET_ROOM : 96 }}
          >
            {diagram}
          </ScrollView>
        )}
        {sheet}
      </View>
    </Screen>
  );
}
