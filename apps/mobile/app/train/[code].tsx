import { isValidLocalDate, normalizeTrainCode } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DemoClockBadge } from '../../src/components/live/DemoClockBadge';
import { LiveStatusCard } from '../../src/components/live/LiveStatusCard';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { BookingSheet } from '../../src/components/train/BookingSheet';
import { Timeline } from '../../src/components/train/Timeline';
import { TrainHero } from '../../src/components/train/TrainHero';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { useServerToday } from '../../src/hooks/useServerToday';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Button } from '../../src/components/ui/button';
import { Chip } from '../../src/components/ui/chip';
import { Text } from '../../src/components/ui/text';
import { bookingTrip } from '../../src/lib/booking';
import { formatDate } from '../../src/lib/format';
import { localName } from '../../src/lib/i18n';
import { applyLive } from '../../src/lib/live-join';
import { unaskedDate, vnDayMonth, vnTime } from '../../src/lib/live-format';
import { lineById } from '../../src/lib/network-lines';
import { trainDays } from '../../src/lib/station-calls';
import { segmentIndexes, segmentSummary, timelineRows } from '../../src/lib/timeline';
import { useFollows } from '../../src/state/follows';
import { askOnFirstFollow } from '../../src/state/notifications';
import { useLiveStatus } from '../../src/state/live';
import { useNetwork, useStationIndex, useTrain, useTrainLive, useTrainRuns } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

export default function TrainScreen() {
  const { t } = useTranslation();
  const { lang, notifyEnabled } = useSettings();
  const insets = useSafeAreaInsets();
  const compact = useBreakpoint() === 'compact';
  const params = useLocalSearchParams<{ code?: string; from?: string; to?: string; service?: string }>();
  const { from, to } = params;
  // As stored, whatever the link spells: answers and follows are matched by code.
  const code = normalizeTrainCode(params.code ?? '');
  const service = params.service && isValidLocalDate(params.service) ? params.service : undefined;
  const train = useTrain(code);
  const index = useStationIndex();
  const network = useNetwork();
  const runs = useTrainRuns(code);
  const liveQuery = useTrainLive(code, service);
  const live = liveQuery.data && !liveQuery.isPlaceholderData && liveQuery.data.trainCode === code ? liveQuery.data : undefined;
  const { serverNow } = useLiveStatus();
  const today = useServerToday();
  const { follow, unfollow, isFollowing } = useFollows();
  const [expanded, setExpanded] = useState<{ before?: boolean; after?: boolean }>({});
  const [booking, setBooking] = useState(false);

  const nameOf = (stationCode: string) => {
    const s = index.get(stationCode);
    return s ? localName(s, lang) : stationCode;
  };

  const stops = train.data?.stops;
  const rows = useMemo(() => {
    if (!stops) return [];
    const base = timelineRows(stops, { from, to, expanded });
    return applyLive(base, live, (time) => (time ? `${t('live.expected')} ${time}` : t('live.unknown')));
  }, [stops, from, to, expanded, live, t]);
  // The reading's time: the server clock when the data last changed.
  const updatedAt = useMemo(() => vnTime(serverNow().toISOString()), [live, serverNow]);
  const summary = useMemo(() => (stops ? segmentSummary(stops, from, to) : null), [stops, from, to]);

  const name = train.data ? localName(train.data, lang) : '';
  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View className={contentClassName()}>
        <ScreenHeader variant="back" title={t('train.title')} subtitle={service ? formatDate(service) : undefined} />
        <DemoClockBadge className="mb-2" />
      </View>
    </>
  );

  if (train.isPending)
    return (
      <Screen>
        {header}
        <LoadingView />
      </Screen>
    );
  if (train.isError)
    return (
      <Screen>
        {header}
        <ErrorView error={train.error} onRetry={() => void train.refetch()} />
      </Screen>
    );

  const allStops = train.data.stops;
  const line = network.data ? lineById(network.data.lines, train.data.lineId) : undefined;
  const { board } = segmentIndexes(allStops, from, to);
  const fromName = summary ? nameOf(summary.from.stationCode) : '';
  const toName = summary ? nameOf(summary.to.stationCode) : '';
  const trip = bookingTrip({ code, fromName, toName, service, boardDayOffset: allStops[board]?.dayOffset ?? 0 });

  const runList = runs.data?.runs ?? [];
  const selected = live?.serviceDate ?? service ?? runList[0]?.serviceDate;
  const followed = live ? isFollowing(code, live.serviceDate) : false;
  const status = (
    <>
      {runList.length > 1 ? (
        <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={t('live.runPicker')}>
          <Text variant="footnote" className="text-ink-2">
            {t('live.runPickerHint', { code })}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {runList.map((r) => (
              <Chip
                key={r.serviceDate}
                label={t('live.runDate', { date: vnDayMonth(r.serviceDate) })}
                selected={r.serviceDate === selected}
                onPress={() => router.setParams({ service: r.serviceDate })}
              />
            ))}
          </View>
        </View>
      ) : null}
      {live ? (
        <>
          <LiveStatusCard
            run={live}
            to={to}
            lang={lang}
            nameOf={nameOf}
            updatedAt={updatedAt}
            runDate={unaskedDate(live.serviceDate, service, today)}
          />
          <Button
            variant={followed ? 'secondary' : 'primary'}
            label={followed ? t('live.following') : t('live.follow')}
            accessibilityLabel={followed ? `${t('live.following')}. ${t('live.unfollow')}` : t('live.follow')}
            accessibilityState={{ selected: followed }}
            onPress={() => {
              if (followed) return unfollow(code, live.serviceDate);
              follow({ trainCode: code, serviceDate: live.serviceDate, fromCode: from, toCode: to });
              if (notifyEnabled) void askOnFirstFollow(t);
            }}
          />
        </>
      ) : null}
    </>
  );

  return (
    <Screen>
      {header}
      <ScrollView contentContainerClassName={contentClassName()} contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        <TrainHero
          code={code}
          name={name}
          days={trainDays(train.data, lang, from, to)}
          lineName={line ? localName(line, lang) : undefined}
          summary={summary}
          fromName={fromName}
          toName={toName}
          onBook={() => setBooking(true)}
          status={status}
        />
        <Text variant="headline" className="pb-1 pt-5" accessibilityRole="header">
          {t('train.timetable')}
        </Text>
        <Text variant="footnote" className="pb-2 text-ink-2">
          {t('train.legend')}
        </Text>
        {/* Phones: keep the km column clear of the floating "Hỏi Bol" button at the bottom right. */}
        <View style={compact ? { paddingRight: 60 } : undefined}>
          <Timeline
            rows={rows}
            service={service}
            lang={lang}
            nameOf={nameOf}
            expanded={expanded}
            onToggle={(side) => setExpanded((e) => ({ ...e, [side]: !e[side] }))}
            onPressStation={(stationCode) => router.push({ pathname: '/station/[code]', params: { code: stationCode } })}
          />
        </View>
      </ScrollView>
      <BookingSheet visible={booking} onClose={() => setBooking(false)} trip={trip} />
    </Screen>
  );
}
