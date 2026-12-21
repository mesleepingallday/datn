import { CachedDataNote } from '../../src/components/CachedDataNote';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { DepartureGroups } from '../../src/components/station/DepartureGroups';
import { LocatorBar } from '../../src/components/line/LocatorBar';
import { Button } from '../../src/components/ui/button';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { Text } from '../../src/components/ui/text';
import { localName } from '../../src/lib/i18n';
import { formatKm } from '../../src/lib/line-diagram';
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

  const kmByCode = useMemo(() => new Map((network.data ?? []).map((s) => [s.code, s.km])), [network.data]);
  const ends = useMemo(() => {
    const line = network.data ?? [];
    if (line.length === 0) return null;
    const sorted = [...line].sort((a, b) => a.km - b.km);
    return { first: sorted[0]!, last: sorted[sorted.length - 1]! };
  }, [network.data]);
  const groups = useMemo(
    () => (calls.data ? groupCalls(calls.data, code, (c) => kmByCode.get(c)) : null),
    [calls.data, code, kmByCode],
  );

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

  const km = kmByCode.get(s.code);
  const name = localName(s, lang);
  const total = ends ? ends.last.km : 0;
  const empty = groups.south.length === 0 && groups.north.length === 0;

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

        {ends && km !== undefined ? (
          <View className="mt-3 gap-1.5">
            <Text variant="footnote" className="text-ink-2">
              {t('common.km', { km: formatKm(km, lang) })}
            </Text>
            <LocatorBar
              fraction={locatorFraction(km, total)}
              startLabel={localName(ends.first, lang)}
              endLabel={localName(ends.last, lang)}
              accessibilityLabel={t('common.locator', { name, km: formatKm(km, lang) })}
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
