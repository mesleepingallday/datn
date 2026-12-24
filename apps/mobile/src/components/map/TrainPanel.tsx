import type { NetworkLineDto } from '@vr/core';
import { RotateCcw, Search } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, View } from 'react-native';
import { shortLineName } from '../../lib/network-lines';
import type { LiveState } from '../../lib/map/live-state';
import type { MapSelection } from '../../lib/map/map-state';
import { momentText } from '../../lib/map/time-slider';
import type { TrainPositions } from '../../hooks/useTrainPositions';
import {
  keepRows,
  searchStations,
  searchTrains,
  stationRows,
  trainRows,
  type StationRowData,
  type TrainRowData,
  type TrainSort,
} from '../../lib/map/train-list';
import { useSettings } from '../../state/settings';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Segmented } from '../ui/segmented';
import { Text } from '../ui/text';
import { StaleNote, type Stale } from './StaleNote';
import { StationRow, TrainRow } from './TrainRow';

type TrainPanelProps = TrainPositions & {
  live: LiveState;
  stale: Stale | null;
  onRetry(): void;
  /** The chosen moment is shown, not now; `forecast` when it is still to come. */
  travelling: boolean;
  forecast: boolean;
  sort: TrainSort;
  onSort(sort: TrainSort): void;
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
export function TrainPanel({ trains, at, live, stale, onRetry, travelling, forecast, sort, onSort, lines, line, nameOf, selected, onTrain, onStation }: TrainPanelProps) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const [tab, setTab] = useState<Tab>('trains');
  const [query, setQuery] = useState('');

  // The trains move every second; the rows, and with them the list, change when their text does.
  const kept = useRef(NO_ROWS);
  const rows = useMemo(() => {
    kept.current = keepRows(kept.current, at ? trainRows(trains, at, t, nameOf, { sort, forecast }) : NO_ROWS);
    return kept.current;
  }, [trains, at, t, nameOf, sort, forecast]);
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
  const time = travelling && at ? momentText(at) : null;
  const none = line
    ? time
      ? t('map.noTrainsOnLineAt', { line: shortLineName(line, lang), time })
      : t('map.noTrainsOnLine', { line: shortLineName(line, lang) })
    : time
      ? t('map.noTrainsAt', { time })
      : t('map.noTrainsNow');
  const noTrains =
    live === 'loading' ? (
      <Note text={t('map.trainsLoading')} />
    ) : live === 'failed' ? (
      <Note text={t('map.trainsFailed')} hint={t('map.trainsFailedHint')} onRetry={onRetry} />
    ) : rows.length > 0 ? (
      <Note text={t('map.noTrainFound', { query: typed })} />
    ) : (
      <Note text={none} />
    );
  // It scrolls away with the rows: a phone has little room.
  const sorting =
    foundTrains.length > 1 ? (
      <View className="flex-row items-center gap-3 border-b border-hairline px-4 pb-2">
        <Text variant="footnote" className="text-ink-2">
          {t('map.sortBy')}
        </Text>
        <Segmented
          className="flex-1"
          accessibilityLabel={t('map.sortBy')}
          value={sort}
          onChange={onSort}
          options={[
            { value: 'code', label: t('map.sortCode') },
            { value: 'time', label: t('map.sortTime') },
          ]}
        />
      </View>
    ) : undefined;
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
      {forecast ? (
        <Text variant="footnote" className="border-b border-hairline px-4 pb-2 text-ink-2">
          {t('map.forecast')}
        </Text>
      ) : null}
      {stale ? <StaleNote stale={stale} className="border-b border-hairline pl-4 pr-2" /> : null}
      {tab === 'trains' ? (
        <FlatList
          {...list}
          key="trains"
          data={foundTrains}
          keyExtractor={(r) => r.key}
          renderItem={renderTrain}
          ListHeaderComponent={sorting}
          ListEmptyComponent={noTrains}
        />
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
