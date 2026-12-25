import { ChevronDown, ChevronUp, TrainFront } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { placeLabel } from '../../lib/live-format';
import type { TimelineRow } from '../../lib/timeline';
import { dayLabel } from '../../lib/timeline';
import { cn } from '../../lib/utils';
import { DayDivider, RailCell, RailRow } from '../line/TimelineRail';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { Time } from '../ui/time';

type TimelineProps = {
  rows: TimelineRow[];
  /** The service date, for "Thứ Bảy, 13/12" dividers; without it they read "Ngày 2". */
  service?: string;
  lang: string;
  nameOf(code: string): string;
  onPressStation(code: string): void;
  /** Expands or collapses the earlier/later stops. */
  onToggle(side: 'before' | 'after'): void;
  /** Which sides are expanded (to offer "collapse"). */
  expanded: { before?: boolean; after?: boolean };
};

/**
 * The train's stops as a vertical line: your segment a thick go rail, day dividers on day
 * changes, stops outside it collapsed into "N ga trước / sau" rows. Tapping a stop opens it.
 */
export function Timeline({ rows, service, lang, nameOf, onPressStation, onToggle, expanded }: TimelineProps) {
  const { t } = useTranslation();
  const hasBefore = expanded.before && !rows.some((r) => r.kind === 'collapsed' && r.side === 'before');
  const hasAfter = expanded.after && !rows.some((r) => r.kind === 'collapsed' && r.side === 'after');

  const collapseRow = (side: 'before' | 'after') => (
    <Tap
      key={`collapse-${side}`}
      className="min-h-12 flex-row items-center gap-2 rounded-control pl-9 web:hover:bg-surface-2"
      onPress={() => onToggle(side)}
      accessibilityRole="button"
      ring="inside"
    >
      <Icon as={ChevronUp} size={18} className="text-go" />
      <Text variant="footnote" className="font-semibold text-go">
        {t('train.collapse')}
      </Text>
    </Tap>
  );

  return (
    <View>
      {hasBefore ? collapseRow('before') : null}
      {rows.map((row) => {
        if (row.kind === 'day') {
          return <DayDivider key={row.key} label={dayLabel(service, row.dayOffset, lang) ?? t('common.dayDivider', { day: row.dayOffset + 1 })} seg={row.seg} />;
        }
        if (row.kind === 'collapsed') {
          const label = t(row.side === 'before' ? 'train.before' : 'train.after', { count: row.count });
          return (
            <Tap
              key={row.key}
              className="min-h-12 flex-row rounded-control web:hover:bg-surface-2"
              onPress={() => onToggle(row.side)}
              accessibilityRole="button"
              accessibilityLabel={label}
              ring="inside"
            >
              <RailCell above={row.side === 'before' ? 'none' : 'idle'} below={row.side === 'after' ? 'none' : 'idle'} dot="outside" />
              <View className="flex-1 flex-row items-center gap-1 py-2.5 pl-2">
                <Text variant="footnote" className="font-semibold text-go">
                  {label}
                </Text>
                <Icon as={ChevronDown} size={18} className="text-go" />
              </View>
            </Tap>
          );
        }
        if (row.kind === 'here') {
          return (
            <RailRow key={row.key} above={row.seg} below={row.seg} dot="none">
              <View className="flex-row items-center gap-2">
                <Icon as={TrainFront} size={18} className="shrink-0 text-go" />
                <Text variant="footnote" className="shrink font-semibold text-go">
                  {t('train.here', { place: placeLabel(t, row.place, nameOf) })}
                </Text>
              </View>
            </RailRow>
          );
        }
        const name = nameOf(row.stop.stationCode);
        const outside = row.role === 'outside';
        const ends = row.role === 'board' || row.role === 'alight';
        const dim = outside || row.passed;
        return (
          <Tap
            key={row.key}
            className={cn('rounded-control web:hover:bg-surface-2', row.passed && 'opacity-60')}
            onPress={() => onPressStation(row.stop.stationCode)}
            accessibilityRole="link"
            accessibilityLabel={`${name}, ${row.time === null ? t('common.noTime') : row.approx ? t('common.approxTime', { time: row.time }) : row.time}`}
            accessibilityHint={t('train.openStation', { name })}
            ring="inside"
          >
            <RailRow above={row.above} below={row.below} dot={row.dot}>
              <View className="flex-row items-center gap-3">
                <Time value={row.time} approx={row.approx} gutter size="timeline" className={dim ? 'text-ink-2' : undefined} />
                <View className="flex-1">
                  <Text variant={ends ? 'headline' : 'body'} className={cn(dim && 'text-ink-2')}>
                    {name}
                  </Text>
                  {row.arrival || row.expected ? (
                    <Text variant="footnote" className="text-ink-2">
                      {[row.arrival ? t('train.arrivesAt', { time: row.arrival }) : null, row.expected].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                </View>
                <Text variant="caption" className="pr-2 text-ink-3">
                  {t('common.km', { km: row.stop.km })}
                </Text>
              </View>
            </RailRow>
          </Tap>
        );
      })}
      {hasAfter ? collapseRow('after') : null}
    </View>
  );
}
