import type { NetworkLineDto } from '@vr/core';
import { RotateCcw, Search } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, View } from 'react-native';
import { shortLineName } from '../../lib/network-lines';
import type { MapSelection } from '../../lib/map/map-state';
import type { TrainPositions } from '../../hooks/useTrainPositions';
import {
  keepRows,
  searchStations,
  searchTrains,
  stationRows,
  trainRows,
  type StationRowData,
  type TrainRowData,
} from '../../lib/map/train-list';
import { useSettings } from '../../state/settings';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Segmented } from '../ui/segmented';
import { Text } from '../ui/text';
import { StationRow, TrainRow } from './TrainRow';

/** Whether the trains are known: an answer stays good while later ones fail. */
export type LiveState = 'loading' | 'failed' | 'ready';

type TrainPanelProps = TrainPositions & {
  live: LiveState;
  onRetry(): void;
  lines: readonly NetworkLineDto[];
  /** The chosen line; `trains` are already only its own. */
  line: NetworkLineDto | null;
  nameOf(code: string): string;
  selected: MapSelection | null;
  onTrain(key: string): void;
  onStation(station: { code: string; lat: number; lng: number }): void;
};

type Tab = 'trains' | 'stations';

const NO_ROWS: readonly TrainRowData[] = [];

function Note({ text, hint, onRetry }: { text: string; hint?: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="items-center gap-1 px-5 py-6" accessibilityLiveRegion="polite">
      <Text variant="footnote" className="text-center font-medium">
        {text}
      </Text>
      {hint ? (
        <Text variant="footnote" className="text-center text-ink-2">
          {hint}
        </Text>
      ) : null}
      {onRetry ? <Button variant="secondary" icon={RotateCcw} className="mt-2" label={t('common.retry')} onPress={onRetry} /> : null}
    </View>
  );
}

/** The trains and the stations of the map as lists, with one search field. */
export function TrainPanel({ trains, at, live, onRetry, lines, line, nameOf, selected, onTrain, onStation }: TrainPanelProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const [tab, setTab] = useState<Tab>('trains');
  const [query, setQuery] = useState('');

  // The trains move every second; the rows, and with them the list, change when their text does.
  const kept = useRef(NO_ROWS);
  const rows = useMemo(() => {
    kept.current = keepRows(kept.current, at ? trainRows(trains, at, t, nameOf) : NO_ROWS);
    return kept.current;
  }, [trains, at, t, nameOf]);
  const foundTrains = useMemo(() => searchTrains(rows, query), [rows, query]);
  const stations = useMemo(() => stationRows(lines, line?.id ?? null, lang), [lines, line, lang]);
  const foundStations = useMemo(() => searchStations(stations, query), [stations, query]);

  const trainKey = selected?.kind === 'train' ? selected.id : null;
  const stationCode = selected?.kind === 'station' ? selected.id : null;
  const pressTrain = useCallback((r: TrainRowData) => onTrain(r.key), [onTrain]);
  const renderTrain = useCallback(
    ({ item }: { item: TrainRowData }) => <TrainRow row={item} selected={item.key === trainKey} onPress={pressTrain} />,
    [trainKey, pressTrain],
  );
  const renderStation = useCallback(
    ({ item }: { item: StationRowData }) => <StationRow row={item} selected={item.code === stationCode} onPress={onStation} />,
    [stationCode, onStation],
  );

  const typed = query.trim();
  const noTrains =
    live === 'loading' ? (
      <Note text={t('map.trainsLoading')} />
    ) : live === 'failed' ? (
      <Note text={t('map.trainsFailed')} hint={t('map.trainsFailedHint')} onRetry={onRetry} />
    ) : rows.length > 0 ? (
      <Note text={t('map.noTrainFound', { query: typed })} />
    ) : (
      <Note text={line ? t('map.noTrainsOnLine', { line: shortLineName(line, lang) }) : t('map.noTrainsNow')} />
    );
  const list = {
    className: 'flex-1',
    keyboardShouldPersistTaps: 'handled',
    initialNumToRender: 10,
    windowSize: 7,
  } as const;

  return (
    <View className="flex-1">
      <View className="gap-2 px-4 pb-2">
        <Input
          icon={Search}
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery('')}
          placeholder={t(tab === 'trains' ? 'map.searchTrains' : 'map.searchStations')}
          accessibilityLabel={t(tab === 'trains' ? 'map.searchTrains' : 'map.searchStations')}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        <Segmented
          accessibilityLabel={t('map.list')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'trains', label: t('map.listTrains') },
            { value: 'stations', label: t('map.listStations') },
          ]}
        />
      </View>
      {tab === 'trains' ? (
        <FlatList {...list} key="trains" data={foundTrains} keyExtractor={(r) => r.key} renderItem={renderTrain} ListEmptyComponent={noTrains} />
      ) : (
        <FlatList
          {...list}
          key="stations"
          data={foundStations}
          keyExtractor={(r) => r.code}
          renderItem={renderStation}
          ListEmptyComponent={<Note text={t('map.noStationFound', { query: typed })} />}
        />
      )}
    </View>
  );
}
