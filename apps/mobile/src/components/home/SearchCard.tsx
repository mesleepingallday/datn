import type { LocalDate } from '@vr/core';
import { router } from 'expo-router';
import { ArrowUpDown, CalendarDays, ChevronDown, CircleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useTheme } from '../../design/theme';
import { stripDays, WEEKDAY_LONG_EN, WEEKDAY_VI, weekdayIndex } from '../../lib/dates';
import { localName } from '../../lib/i18n';
import { relativeDay } from '../../lib/popular-routes';
import { effectiveDate, type Side } from '../../lib/search-draft';
import { searchProblem } from '../../lib/search-form';
import { useStationIndex } from '../../state/queries';
import { useRecents, useSearchDraft } from '../../state/search-draft';
import { useSettings } from '../../state/settings';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Divider, hairlineBorder } from '../ui/divider';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { WeekStrip } from '../ui/week-strip';

/** Width of the "Từ / Đến / Ngày đi" label column, so the values line up. */
const LABEL_W = 72;

/** "Mai, Thứ Sáu 12/12" / "Tomorrow, Friday 12/12". */
function useDateLabel(today: LocalDate, date: LocalDate): string {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const rel = relativeDay(today, date);
  const [, m, d] = date.split('-');
  const w = weekdayIndex(date);
  const day = `${(lang === 'vi' ? WEEKDAY_VI : WEEKDAY_LONG_EN)[w]} ${d}/${m}`;
  return rel ? `${t(rel === 'today' ? 'search.today' : 'search.tomorrow')}, ${day}` : day;
}

function StationRow({ side, code }: { side: Side; code: string | null }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const index = useStationIndex();
  const station = code ? index.get(code) : undefined;
  const label = t(side === 'from' ? 'search.from' : 'search.to');
  const value = station ? localName(station, lang) : code;
  return (
    <Tap
      ring="inside"
      className="min-h-14 flex-row items-center rounded-control px-4 py-3 pr-16 web:hover:bg-surface-2 active:bg-surface-2"
      onPress={() => router.push({ pathname: '/pick-station', params: { side } })}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? t('search.pickStation')}`}
    >
      <Text variant="footnote" className="text-ink-2" style={{ width: LABEL_W }}>
        {label}
      </Text>
      <Text variant="headline" className={value ? 'flex-1' : 'flex-1 font-sans text-ink-3'} numberOfLines={2}>
        {value ?? t('search.pickStation')}
      </Text>
    </Tap>
  );
}

/** The 48 dp round swap button on the divider; its icon turns 180° on each press. */
function SwapButton({ onSwap }: { onSwap(): void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduce = useReduceMotion();
  const turns = useSharedValue(0);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turns.value * 180}deg` }] }));
  return (
    <Tap
      className="h-12 w-12 items-center justify-center rounded-full border-hairline bg-surface web:hover:bg-surface-2 active:bg-surface-2"
      style={hairlineBorder}
      onPress={() => {
        const next = Math.round(turns.value) + 1;
        turns.value = reduce ? next : withTiming(next, { duration: 240 });
        onSwap();
      }}
      accessibilityRole="button"
      accessibilityLabel={t('search.swap')}
    >
      <Animated.View style={spin}>
        <ArrowUpDown size={20} color={colors.go} />
      </Animated.View>
    </Tap>
  );
}

/** Home's search: From, To (with swap), the date (opening a week strip) and "Tìm tàu". */
export function SearchCard({ today }: { today: LocalDate }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { draft, swap, setDate } = useSearchDraft();
  const { addRecent } = useRecents();
  const [picking, setPicking] = useState(false);
  const [tried, setTried] = useState(false);
  const date = effectiveDate(draft, today);
  const dateLabel = useDateLabel(today, date);
  const { from, to } = draft;
  const problem = searchProblem(from, to);
  const fullDate = stripDays(date, lang, 1)[0]!.label;

  const submit = () => {
    if (problem || !from || !to) {
      setTried(true);
      return;
    }
    addRecent({ from, to });
    router.push({ pathname: '/results', params: { from, to, date } });
  };

  return (
    <Card className="gap-0 p-2">
      <View>
        <StationRow side="from" code={from} />
        <Divider inset={16} className="mx-0" />
        <StationRow side="to" code={to} />
        <View className="absolute bottom-0 right-3 top-0 justify-center">
          <SwapButton onSwap={swap} />
        </View>
      </View>
      <Divider inset={16} />
      <Tap
        ring="inside"
        className="min-h-14 flex-row items-center rounded-control px-4 py-3 web:hover:bg-surface-2 active:bg-surface-2"
        onPress={() => setPicking((p) => !p)}
        accessibilityRole="button"
        accessibilityLabel={`${t('search.date')}: ${fullDate}`}
        accessibilityHint={t('search.changeDate')}
        accessibilityState={{ expanded: picking }}
      >
        <Text variant="footnote" className="text-ink-2" style={{ width: LABEL_W }}>
          {t('search.date')}
        </Text>
        <Text className="flex-1 font-medium">{dateLabel}</Text>
        <Icon as={picking ? ChevronDown : CalendarDays} size={20} className="text-go" />
      </Tap>
      {picking ? (
        <WeekStrip
          start={today}
          value={date}
          onChange={(d) => {
            setDate(d);
            setPicking(false);
          }}
          className="px-2 pb-2"
        />
      ) : null}
      {tried && problem ? (
        <View className="flex-row items-start gap-1.5 px-4 pb-1 pt-2" accessibilityLiveRegion="polite">
          <Icon as={CircleAlert} size={16} className="mt-px text-danger" />
          <Text variant="footnote" className="shrink text-danger">
            {t(problem === 'same' ? 'search.problems.same' : 'search.problems.missing')}
          </Text>
        </View>
      ) : null}
      <Button size="lg" label={t('search.submit')} onPress={submit} className="mx-2 mb-2 mt-3" />
    </Card>
  );
}
