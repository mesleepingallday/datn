import { MAIN_LINE_ID } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CachedDataNote } from '../../src/components/CachedDataNote';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { DepartureGroups } from '../../src/components/station/DepartureGroups';
import { LocatorBar } from '../../src/components/line/LocatorBar';
import { Button } from '../../src/components/ui/button';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { Text } from '../../src/components/ui/text';
import { localName } from '../../src/lib/i18n';
import { formatKm } from '../../src/lib/line-diagram';
import { lineById, lineOfStation } from '../../src/lib/network-lines';
import { groupCalls, locatorFraction } from '../../src/lib/station-calls';
import { useNetwork, useStation, useStationIndex, useStationTrains } from '../../src/state/queries';
import { useSearchDraft } from '../../src/state/search-draft';
import { useSettings } from '../../src/state/settings';

export default function StationScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { setStation } = useSearchDraft();
  const insets = useSafeAreaInsets();
  const { code = '' } = useLocalSearchParams<{ code?: string }>();
  const station = useStation(code);
  const calls = useStationTrains(code);
  const network = useNetwork();
  const index = useStationIndex();

  const lines = network.data?.lines;
  const groups = useMemo(() => {
    if (!calls.data) return null;
    const all = lines ?? [];
    const mainKm = new Map(lineById(all, MAIN_LINE_ID)?.stations.map((s) => [s.code, s.km]));
    return groupCalls(calls.data, code, (c) => mainKm.get(c), all.map((l) => l.id));
  }, [calls.data, code, lines]);
  // Where the station sits on its line, for the locator bar.
  const position = useMemo(() => {
    const line = lineOfStation(lines ?? [], code);
    const km = line?.stations.find((s) => s.code === code)?.km;
    const first = line?.stations[0];
    const last = line?.stations[line.stations.length - 1];
    return line && first && last && km !== undefined ? { line, km, first, last } : null;
  }, [lines, code]);

  const nameOf = (stationCode: string) => {
    const s = index.get(stationCode);
    return s ? localName(s, lang) : stationCode;
  };

  // The stack header is off: this screen draws its own back row and large title.
  const header = <Stack.Screen options={{ headerShown: false, title: station.data ? localName(station.data, lang) : code }} />;

  // Saved data (offline) still shows, with a note; the error view is only for nothing to show.
  const failed = station.isError && !station.data ? station : calls.isError && !calls.data ? calls : null;
  if (failed)
    return (
      <Screen>
        {header}
        <View className={contentClassName()}>
          <ScreenHeader title={code} back />
        </View>
        <ErrorView
          error={failed.error}
          onRetry={() => {
            void station.refetch();
            void calls.refetch();
          }}
        />
      </Screen>
    );
  const s = station.data;
  if (!s || !groups)
    return (
      <Screen>
        {header}
        <View className={contentClassName()}>
          <ScreenHeader title={code} back />
        </View>
        <LoadingView />
      </Screen>
    );

  const name = localName(s, lang);
  const empty = !groups.main && groups.others.length === 0;
  const lineName = position ? localName(position.line, lang) : '';
  const km = position?.line.kmMarkers ? formatKm(position.km, lang) : null;

  return (
    <Screen>
      {header}
      <ScrollView
        contentContainerClassName={contentClassName()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
      >
        <ScreenHeader
          title={name}
          subtitle={s.province ? t('station.subtitle', { province: s.province, code: s.code }) : s.code}
          back
        />
        <CachedDataNote query={station.isError ? station : calls} className="mt-2" />

        {position ? (
          <View className="mt-3 gap-1.5">
            {km ? (
              <Text variant="footnote" className="text-ink-2">
                {t('common.km', { km })}
              </Text>
            ) : null}
            <LocatorBar
              fraction={locatorFraction(position.km, position.last.km)}
              startLabel={localName(position.first, lang)}
              endLabel={localName(position.last, lang)}
              accessibilityLabel={
                km ? t('common.locator', { name, km, line: lineName }) : t('common.locatorNoKm', { name, line: lineName })
              }
            />
          </View>
        ) : null}

        <View className="mt-6 flex-row gap-3">
          <Button
            className="flex-1"
            label={t('station.departFromHere')}
            onPress={() => {
              setStation('from', s.code);
              router.dismissTo('/');
            }}
          />
          <Button
            className="flex-1"
            variant="secondary"
            label={t('station.arriveHere')}
            onPress={() => {
              setStation('to', s.code);
              router.dismissTo('/');
            }}
          />
        </View>
        <Button
          className="mt-1 self-start"
          variant="ghost"
          icon={MapPin}
          label={t('station.showOnMap')}
          onPress={() => router.navigate({ pathname: '/map', params: { focus: s.code, k: String(Date.now()) } })}
        />

        <View className="mt-5">
          {empty ? (
            <Text className="text-ink-2">{t('station.noTrains')}</Text>
          ) : (
            <DepartureGroups groups={groups} nameOf={nameOf} />
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
