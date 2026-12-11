import type { ClockDto } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { vnTime } from '../../lib/live-format';
import { cn } from '../../lib/utils';
import { useClock } from '../../state/queries';
import { Text } from '../ui/text';
import { Time } from '../ui/time';

type DemoClockBadgeProps = {
  /** The `/clock` reading; default: the shared `useClock()` query. */
  clock?: ClockDto | null;
  className?: string;
};

/** "Giờ demo 12:54" in screen headers while the server runs on a demo clock; nothing otherwise. */
function DemoClockBadge({ clock, className }: DemoClockBadgeProps) {
  const query = useClock();
  const c = clock === undefined ? query.data : clock;
  const { t } = useTranslation();
  if (!c?.demo) return null;
  const time = vnTime(c.now);
  return (
    <View
      className={cn('min-h-7 flex-row items-center self-start rounded-full bg-surface-2 px-3 py-1', className)}
      accessible
      accessibilityLabel={t('live.demoTime', { time })}
    >
      <Text variant="footnote" className="mr-1 text-ink-2">
        {t('live.demoLabel')}
      </Text>
      <Time value={time} size="footnote" className="text-ink-2" />
    </View>
  );
}

export { DemoClockBadge };
export type { DemoClockBadgeProps };
