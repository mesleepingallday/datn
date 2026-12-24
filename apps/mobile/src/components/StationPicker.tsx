import { MAIN_LINE_ID, type Station } from '@vr/core';
import { Search } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localName } from '../lib/i18n';
import { CONTENT_MAX_WIDTH } from '../lib/breakpoints';
import { MAJOR_STATIONS } from '../lib/line-diagram';
import { lineById } from '../lib/network-lines';
import { recentStations } from '../lib/recents';
import { useNetwork, useStationIndex, useStations } from '../state/queries';
import { useRecents } from '../state/search-draft';
import { useSettings } from '../state/settings';
import { LineChips } from './line/LineChips';
import { LineDiagram } from './line/LineDiagram';
import { Skeleton } from './ui/skeleton';
import { Input } from './ui/input';
import { InsetGroup } from './ui/list';
import { HAIRLINE } from './ui/divider';
import { Tap } from './ui/tap';
import { Text } from './ui/text';
import { EmptyView, ErrorView } from './StateViews';

function useDebounced(value: string, ms: number): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

type StationSearchProps = {
  onPick(code: string): void;
  /** The station chosen for the other end of the trip: shown, but not pickable. */
  otherSide?: string | null;
  /** Rendered above the search field, inside the same column (the screen header). */
  header?: ReactNode;
};

/** One station in a list group: name, then province and code. Disabled for the other end. */
function StationRow({ station, index, off, onPick }: { station: Station; index: number; off: boolean; onPick(code: string): void }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const name = localName(station, lang);
  return (
    <Tap
      ring="inside"
      className={`min-h-14 justify-center px-4 py-2.5 ${off ? 'opacity-40' : 'web:hover:bg-surface-2 active:bg-surface-2'}`}
      onPress={() => onPick(station.code)}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={off ? t('picker.otherSide', { name }) : `${name}, ${station.province}`}
    >
      {index > 0 ? (
        <View className="absolute left-4 right-0 top-0 bg-hairline" style={{ height: HAIRLINE }} />
      ) : null}
      <Text variant="headline">{name}</Text>
      <View className="flex-row gap-2">
        <Text variant="footnote" className="shrink text-ink-2">
          {station.province}
        </Text>
        <Text variant="footnote" className="text-ink-3">
          {station.code}
        </Text>
      </View>
    </Tap>
  );
}

function StationGroup({ title, stations, otherSide, onPick }: { title?: string; stations: Station[]; otherSide?: string | null; onPick(code: string): void }) {
  if (stations.length === 0) return null;
  return (
    <InsetGroup title={title}>
      {stations.map((s, i) => (
        <StationRow key={s.code} station={s} index={i} off={s.code === otherSide} onPick={onPick} />
      ))}
    </InsetGroup>
  );
}

/** Empty query: recent stations, the major stations, then one rail line in full, to choose. */
function Browse({ otherSide, onPick }: { otherSide?: string | null; onPick(code: string): void }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const index = useStationIndex();
  const network = useNetwork();
  const [lineId, setLineId] = useState(MAIN_LINE_ID);
  const lines = network.data?.lines ?? [];
  const line = lineById(lines, lineId) ?? lines[0];
  const { recents } = useRecents();
  const pick = (codes: readonly string[]) => codes.map((c) => index.get(c)).filter((s): s is Station => s !== undefined);
  const recent = pick(recentStations(recents));
  const major = pick(MAJOR_STATIONS);
  return (
    <View className="gap-7">
      <StationGroup title={t('picker.recent')} stations={recent} otherSide={otherSide} onPick={onPick} />
      <StationGroup title={t('picker.major')} stations={major} otherSide={otherSide} onPick={onPick} />
      <View className="gap-2">
        {line ? (
          <Text variant="footnote" className="px-4 text-ink-2" accessibilityRole="header">
            {t('picker.line', { line: localName(line, lang) })}
          </Text>
        ) : null}
        {network.isError ? (
          <ErrorView error={network.error} onRetry={() => void network.refetch()} />
        ) : line ? (
          <>
            <LineChips lines={lines} value={line.id} onChange={setLineId} />
            <LineDiagram line={line} onPick={onPick} disabled={otherSide ? [otherSide] : []} />
          </>
        ) : (
          <View className="gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} height={40} />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

function Results({ q, otherSide, onPick }: { q: string; otherSide?: string | null; onPick(code: string): void }) {
  const { t } = useTranslation();
  const stations = useStations(q);
  if (stations.isError) return <ErrorView error={stations.error} onRetry={() => void stations.refetch()} />;
  if (!stations.data) {
    return (
      <View className="gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={56} />
        ))}
      </View>
    );
  }
  if (stations.data.length === 0) return <EmptyView message={t('picker.empty')} />;
  return <StationGroup stations={stations.data} otherSide={otherSide} onPick={onPick} />;
}

/** The picker body: a search field over Browse (empty query) or the matching stations. */
export function StationSearch({ onPick, otherSide, header }: StationSearchProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const q = useDebounced(text, 200).trim();
  const typing = useMemo(() => text.trim().length > 0, [text]);

  return (
    <KeyboardAwareScrollView
      keyboardShouldPersistTaps="handled"
      bottomOffset={16}
      // A style, not a className: NativeWind does not map contentContainerClassName on this third-party ScrollView.
      contentContainerStyle={{ width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: insets.bottom + 32 }}
    >
      {header}
      <Input
        icon={Search}
        value={text}
        onChangeText={setText}
        onClear={() => setText('')}
        placeholder={t('picker.search')}
        accessibilityLabel={t('picker.search')}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        containerClassName="pb-5 pt-1"
      />
      {typing && q ? (
        <Results q={q} otherSide={otherSide} onPick={onPick} />
      ) : (
        <Browse otherSide={otherSide} onPick={onPick} />
      )}
    </KeyboardAwareScrollView>
  );
}
