import type { LocalDate } from '@vr/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';
import { stripDays } from '../../lib/dates';
import { cn } from '../../lib/utils';
import { Tap } from './tap';
import { Text } from './text';

type WeekStripProps = {
  /** The first day shown, usually today (VN). */
  start: LocalDate;
  /** The selected day. */
  value: LocalDate;
  onChange(date: LocalDate): void;
  /** Number of days; 14 by default. */
  days?: number;
  className?: string;
};

/**
 * A horizontal strip of day chips, two lines each (weekday, then day/month). The selected day is
 * go-soft with go text and is marked selected for screen readers. Each chip is ≥ 56×56.
 */
function WeekStrip({ start, value, onChange, days = 14, className }: WeekStripProps) {
  const { t, i18n } = useTranslation();
  const items = useMemo(() => stripDays(start, i18n.language, days), [start, i18n.language, days]);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className={className}
      contentContainerClassName="gap-2 py-1"
      accessibilityLabel={t('common.pickDate')}
    >
      {items.map((d) => {
        const selected = d.date === value;
        return (
          <Tap
            key={d.date}
            onPress={() => onChange(d.date)}
            className={cn(
              'min-h-14 min-w-14 items-center justify-center rounded-control px-2 py-1.5',
              selected ? 'bg-go-soft' : 'bg-surface-2 web:hover:bg-hairline active:opacity-80',
            )}
            accessibilityRole="button"
            accessibilityLabel={d.label}
            accessibilityState={{ selected }}
          >
            <Text variant="caption" className={selected ? 'text-go' : 'text-ink-2'}>
              {d.weekday}
            </Text>
            <Text variant="footnote" className={cn('font-semibold', selected ? 'text-go' : 'text-ink')}>
              {d.dayMonth}
            </Text>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

export { WeekStrip };
export type { WeekStripProps };
