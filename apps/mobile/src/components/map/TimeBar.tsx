import { ChevronDown, Clock, RotateCcw } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import { momentText, type TravelPhase } from '../../lib/map/time-slider';
import { cn } from '../../lib/utils';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { TimeSlider } from './TimeSlider';

const press = 'min-h-11 min-w-11 items-center justify-center rounded-control web:hover:bg-surface-2 active:bg-surface-2';

/** A small card over the bar of a phone, clear of the map's edges. */
export function SlotCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View className="mx-2 mb-2 rounded-card px-3" style={[shadow, { backgroundColor: colors.surface }]}>
      {children}
    </View>
  );
}

type TimeBarProps = {
  /** The chosen moment, null for now, and how far its answer is. */
  at: Date | null;
  phase: TravelPhase;
  /** The moment the trains on the map are of. */
  shownAt: Date | null;
  onChange(at: Date | null): void;
  onRetry(): void;
};

/**
 * Which moment is asked for. Until its answer is there it does not say that it is shown: the
 * trains on the map are still the former ones.
 */
function Label({ at, phase, shownAt, onRetry, className }: Omit<TimeBarProps, 'onChange'> & { className?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const time = at ? momentText(at) : '';
  const text =
    phase === 'now'
      ? t('map.timeHint')
      : phase === 'loading'
        ? t('map.timeLoading', { time })
        : phase === 'ready'
          ? t('map.timeAt', { time })
          : shownAt?.getTime() === at?.getTime()
            ? t('map.timeNotRefreshed', { time })
            : shownAt
              ? t('map.timeFailedShown', { time, shown: momentText(shownAt) })
              : t('map.timeFailed', { time });
  return (
    <View className={cn('flex-row items-center gap-2', className)}>
      {phase === 'loading' ? <ActivityIndicator size="small" color={colors.go} /> : null}
      <Text
        variant="footnote"
        className={cn('shrink', phase === 'now' ? 'text-ink-2' : 'font-medium', phase === 'failed' && 'text-warn')}
        // The slider reads out the time itself; only an answer that did not come is news.
        accessibilityLiveRegion={phase === 'failed' ? 'polite' : 'none'}
      >
        {text}
      </Text>
      {phase === 'failed' ? (
        <Tap ring="inside" className={press} accessibilityRole="button" accessibilityLabel={t('common.retry')} onPress={onRetry}>
          <Icon as={RotateCcw} size={20} className="text-go" />
        </Tap>
      ) : null}
    </View>
  );
}

function NowButton({ onPress }: { onPress(): void }) {
  const { t } = useTranslation();
  return (
    <Tap ring="inside" className={cn(press, 'px-3')} accessibilityRole="button" accessibilityLabel={t('map.timeNow')} onPress={onPress}>
      <Text variant="footnote" className="font-semibold text-go">
        {t('map.timeNow')}
      </Text>
    </Tap>
  );
}

/** Phones, in the slot's card: the label with "Hiện tại" and, while `open`, the slider under it, so that it stays under the finger. */
export function TimeRows({ open, onOpen, ...bar }: TimeBarProps & { open: boolean; onOpen?(open: boolean): void }) {
  const { t } = useTranslation();
  return (
    <>
      <View className="min-h-11 flex-row items-center">
        <Label {...bar} className="flex-1" />
        {bar.at ? <NowButton onPress={() => bar.onChange(null)} /> : null}
        {onOpen ? (
          <Tap
            ring="inside"
            className={press}
            accessibilityRole="button"
            accessibilityLabel={t(open ? 'map.timeClose' : 'map.timeOpenLabel')}
            accessibilityState={{ expanded: open }}
            aria-expanded={open}
            onPress={() => onOpen(!open)}
          >
            <Icon as={open ? ChevronDown : Clock} size={20} className="text-ink-2" />
          </Tap>
        ) : null}
      </View>
      {open ? <TimeSlider at={bar.at} onChange={bar.onChange} /> : null}
    </>
  );
}

/** Wide windows: one line under the map. The sides have fixed widths, so the slider keeps its place. */
export function TimeStrip(bar: TimeBarProps) {
  return (
    <View className="min-h-14 flex-row items-center gap-3 border-t border-hairline bg-surface px-4">
      <Icon as={Clock} size={20} className="text-ink-2" />
      <Label {...bar} className="w-56" />
      <TimeSlider className="flex-1" at={bar.at} onChange={bar.onChange} />
      <View className="w-24 items-end">{bar.at ? <NowButton onPress={() => bar.onChange(null)} /> : null}</View>
    </View>
  );
}
