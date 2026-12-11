import { isValidLocalDate } from '@vr/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorView, LoadingView } from '../../src/components/StateViews';
import { BookingSheet } from '../../src/components/train/BookingSheet';
import { Timeline } from '../../src/components/train/Timeline';
import { TrainHero } from '../../src/components/train/TrainHero';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { Text } from '../../src/components/ui/text';
import { bookingTrip } from '../../src/lib/booking';
import { formatDate } from '../../src/lib/format';
import { localName } from '../../src/lib/i18n';
import { segmentIndexes, segmentSummary, timelineRows } from '../../src/lib/timeline';
import { useStationIndex, useTrain } from '../../src/state/queries';
import { useSettings } from '../../src/state/settings';

export default function TrainScreen() {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const insets = useSafeAreaInsets();
  const compact = useBreakpoint() === 'compact';
  const params = useLocalSearchParams<{ code?: string; from?: string; to?: string; service?: string }>();
  const { code = '', from, to } = params;
  const service = params.service && isValidLocalDate(params.service) ? params.service : undefined;
  const train = useTrain(code);
  const index = useStationIndex();
  const [expanded, setExpanded] = useState<{ before?: boolean; after?: boolean }>({});
  const [booking, setBooking] = useState(false);

  const nameOf = (stationCode: string) => {
    const s = index.get(stationCode);
    return s ? localName(s, lang) : stationCode;
  };

  const stops = train.data?.stops;
  const rows = useMemo(() => (stops ? timelineRows(stops, { from, to, expanded }) : []), [stops, from, to, expanded]);
  const summary = useMemo(() => (stops ? segmentSummary(stops, from, to) : null), [stops, from, to]);

  const name = train.data ? localName(train.data, lang) : '';
  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View className={contentClassName()}>
        <ScreenHeader variant="back" title={t('train.title')} subtitle={service ? formatDate(service) : undefined} />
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
  const { board } = segmentIndexes(allStops, from, to);
  const fromName = summary ? nameOf(summary.from.stationCode) : '';
  const toName = summary ? nameOf(summary.to.stationCode) : '';
  const trip = bookingTrip({ code, fromName, toName, service, boardDayOffset: allStops[board]?.dayOffset ?? 0 });

  return (
    <Screen>
      {header}
      <ScrollView contentContainerClassName={contentClassName()} contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        <TrainHero code={code} name={name} summary={summary} fromName={fromName} toName={toName} onBook={() => setBooking(true)} />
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
