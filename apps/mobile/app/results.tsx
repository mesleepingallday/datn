import { isValidLocalDate, runKey, type LocalDate } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateSwitcher } from '../src/components/results/DateSwitcher';
import { JourneyRow } from '../src/components/results/JourneyRow';
import { RouteHeader } from '../src/components/results/RouteHeader';
import { DemoClockBadge } from '../src/components/live/DemoClockBadge';
import { StatusPill } from '../src/components/live/StatusPill';
import { CachedDataNote } from '../src/components/CachedDataNote';
import { EmptyView, ErrorView } from '../src/components/StateViews';
import { Content, contentClassName, Screen } from '../src/components/ui/screen';
import { Skeleton } from '../src/components/ui/skeleton';
import { Text } from '../src/components/ui/text';
import { localName } from '../src/lib/i18n';
import { journeyTags } from '../src/lib/journey';
import { isUnconfirmed } from '../src/lib/offline-cache';
import { liveByRun } from '../src/lib/live-join';
import { statusLabel as runStatusLabel } from '../src/lib/live-format';
import { searchProblem } from '../src/lib/search-form';
import { useServerToday } from '../src/hooks/useServerToday';
import { useLive, useSearch, useStationIndex } from '../src/state/queries';
import { useSettings } from '../src/state/settings';

function SkeletonRows() {
  const { t } = useTranslation();
  return (
    <View className="gap-3 pt-2" accessible accessibilityRole="progressbar" accessibilityLabel={t('results.loading')}>
      {[0, 1, 2].map((i) => (
        <View key={i} className="gap-3 rounded-card bg-surface p-4">
          <Skeleton width={56} height={24} radius="full" />
          <Skeleton height={36} />
          <Skeleton width="60%" height={14} />
        </View>
      ))}
    </View>
  );
}

export default function ResultsScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { from = '', to = '', date } = useLocalSearchParams<{ from?: string; to?: string; date?: string }>();
  const index = useStationIndex();
  const problem = searchProblem(from, to);
  const dateInvalid = date !== undefined && !isValidLocalDate(date);
  const search = useSearch({ from, to, date, enabled: problem === null && !dateInvalid });
  const today = useServerToday();
  const day: LocalDate = date && !dateInvalid ? date : today;
  const live = useLive();
  // No room here to say from when an old status is: none is better.
  const oldStatus = isUnconfirmed(live, Date.now());
  const liveRuns = useMemo(() => liveByRun((oldStatus ? undefined : live.data?.runs) ?? []), [live.data, oldStatus]);

  const nameOf = (code: string) => {
    const s = index.get(code);
    return s ? localName(s, lang) : code;
  };
  const fromName = nameOf(from);
  const toName = nameOf(to);

  // While a new day loads, the previous day's rows stay (keepPreviousData) but are dimmed.
  const journeys = search.data;
  const tags = useMemo(() => (journeys ? journeyTags(journeys) : []), [journeys]);
  const stale = search.isPlaceholderData;
  const setDate = (d: LocalDate) => router.setParams({ date: d });
  const switcher = <DateSwitcher value={day} today={today} onChange={setDate} />;

  const header = (
    <View className="gap-3 pb-3">
      <RouteHeader fromName={fromName} toName={toName} />
      <DemoClockBadge />
      <CachedDataNote query={search} />
      {switcher}
      {journeys && journeys.length > 0 && !stale ? (
        <Text variant="footnote" className="text-ink-2">
          {t('results.count', { count: journeys.length })}
        </Text>
      ) : null}
    </View>
  );

  let body;
  if (problem || dateInvalid) {
    body = <EmptyView pose="oops" message={problem ? t(`search.problems.${problem}`) : t('results.invalidDate')} />;
  } else if (search.isError && !search.data) {
    body = (
      <>
        <Content>
          <RouteHeader fromName={fromName} toName={toName} />
        </Content>
        <ErrorView error={search.error} onRetry={() => void search.refetch()} />
      </>
    );
  } else if (!journeys || (stale && search.isFetching && journeys.length === 0)) {
    body = (
      <Content className="flex-1">
        {header}
        <SkeletonRows />
      </Content>
    );
  } else if (journeys.length === 0) {
    body = (
      <>
        <Content>
          <RouteHeader fromName={fromName} toName={toName} />
        </Content>
        <EmptyView title={t('results.emptyTitle')} message={t('results.emptyHint')}>
          <DateSwitcher value={day} today={today} onChange={setDate} className="w-full grow-0 self-stretch" />
        </EmptyView>
      </>
    );
  } else {
    body = (
      <FlatList
        data={journeys}
        keyExtractor={(j) => `${j.trainCode}-${j.serviceDate}`}
        contentContainerClassName={contentClassName()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View className="h-3" />}
        renderItem={({ item, index: i }) => {
          const run = liveRuns.get(runKey(item.trainCode, item.serviceDate));
          const statusLabel = run
            ? runStatusLabel(t, run.status, run.delayMin, run.basis)
            : undefined;
          return (
            <View style={{ opacity: stale ? 0.5 : 1 }}>
              <JourneyRow
                journey={item}
                fromName={fromName}
                toName={toName}
                tags={tags[i] ?? []}
                status={run ? <StatusPill status={run.status} basis={run.basis} delayMin={run.delayMin} /> : undefined}
                statusLabel={statusLabel}
                onPress={() =>
                  router.push({
                    pathname: '/train/[code]',
                    params: { code: item.trainCode, from, to, service: item.serviceDate },
                  })
                }
              />
            </View>
          );
        }}
        ListFooterComponent={
          journeys.some((j) => j.arrivalIsEstimate) ? (
            <Text variant="footnote" className="pt-4 text-ink-2">
              ~ {t('results.estimateNote')}
            </Text>
          ) : undefined
        }
      />
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      {body}
    </Screen>
  );
}
