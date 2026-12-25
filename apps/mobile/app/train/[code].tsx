import { isValidLocalDate, normalizeTrainCode } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DemoClockBadge } from '../../src/components/live/DemoClockBadge';
import { LiveStatusCard } from '../../src/components/live/LiveStatusCard';
import { CachedDataNote } from '../../src/components/CachedDataNote';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { BookingSheet } from '../../src/components/train/BookingSheet';
import { ShareTripButton } from '../../src/components/train/ShareTripButton';
import { Timeline } from '../../src/components/train/Timeline';
import { TrainHero } from '../../src/components/train/TrainHero';
import { useRunToBoard } from '../../src/hooks/useRunToBoard';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { useServerToday } from '../../src/hooks/useServerToday';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Button } from '../../src/components/ui/button';
import { Chip } from '../../src/components/ui/chip';
import { Text } from '../../src/components/ui/text';
import { bookingTrip } from '../../src/lib/booking';
import { shareBase } from '../../src/lib/share';
import { isUnconfirmed, momentLabel, readingTime } from '../../src/lib/offline-cache';
import { formatDate } from '../../src/lib/format';
import { localName } from '../../src/lib/i18n';
import { applyLive, stopTimesText } from '../../src/lib/live-join';
import { unaskedDate, vnDayMonth, vnTime } from '../../src/lib/live-format';
import { lineById } from '../../src/lib/network-lines';
import { trainDays } from '../../src/lib/station-calls';
import { segmentIndexes, segmentSummary, timelineRows } from '../../src/lib/timeline';
import { runChoices } from '../../src/lib/run-to-board';
import { useFollows } from '../../src/state/follows';
import { askOnFirstFollow } from '../../src/state/notifications';
import { useLiveStatus } from '../../src/state/live';
import { useNetwork, useStationIndex, useTrain, useTrainLive, useTrainRuns } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

export default function TrainScreen() {
  const { t } = useTranslation();
  const { lang, notifyEnabled, apiUrl } = useSettings();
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
  // Until it is known which run is meant, none is shown: following the server's own choice would be for another day.
  const choosing = useRunToBoard(code, from, service);
  const liveQuery = useTrainLive(code, service);
  const live =
    !choosing && liveQuery.data && !liveQuery.isPlaceholderData && liveQuery.data.trainCode === code ? liveQuery.data : undefined;
  const { serverNow, demo } = useLiveStatus();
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
    return applyLive(base, live, (times) => stopTimesText(t, times));
  }, [stops, from, to, expanded, live, t]);
  const fetchedAt = liveQuery.dataUpdatedAt;
  const updatedAt = useMemo(() => {
    const now = serverNow().getTime();
    return momentLabel(readingTime({ dataUpdatedAt: fetchedAt, localNow: Date.now(), serverNow: now, demo }), now);
  }, [fetchedAt, serverNow, demo]);
  const summary = useMemo(() => (stops ? segmentSummary(stops, from, to) : null), [stops, from, to]);

  const name = train.data ? localName(train.data, lang) : '';
  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View className={contentClassName()}>
        <ScreenHeader variant="back" title={t('train.title')} subtitle={service ? formatDate(service) : undefined} />
        <DemoClockBadge className="mb-2" />
        <CachedDataNote query={train} className="mb-2" />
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
  if (train.isError && !train.data)
    return (
      <Screen>
        {header}
        <ErrorView error={train.error} onRetry={() => void train.refetch()} />
      </Screen>
    );

  const allStops = train.data.stops;
  const line = network.data ? lineById(network.data.lines, train.data.lineId) : undefined;
  const { board, whole } = segmentIndexes(allStops, from, to);
  const fromName = summary ? nameOf(summary.from.stationCode) : '';
  const toName = summary ? nameOf(summary.to.stationCode) : '';
  // With only the boarding station known the trip is the whole run, whose first day need not be the passenger's.
  const bookingDate = from && whole && from !== allStops[0]?.stationCode ? undefined : service;
  const trip = bookingTrip({ code, fromName, toName, service: bookingDate, boardDayOffset: allStops[board]?.dayOffset ?? 0 });

  const runDates = runChoices(runs.data?.runs ?? [], live?.serviceDate);
  const selected = live?.serviceDate ?? service ?? runDates[0];
  const followed = live ? isFollowing(code, live.serviceDate) : false;
  const status = (
    <>
      {runDates.length > 1 ? (
        <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={t('live.runPicker')}>
          <Text variant="footnote" className="text-ink-2">
            {t('live.runPickerHint', { code })}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {runDates.map((date) => (
              <Chip
                key={date}
                label={t('live.runDate', { date: vnDayMonth(date) })}
                selected={date === selected}
                onPress={() => router.setParams({ service: date })}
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
          <ShareTripButton base={shareBase(apiUrl)} run={live} from={from} to={to} fromName={fromName} toName={toName} isOld={isUnconfirmed(liveQuery, Date.now())} />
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
