import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from '../ui/text';
import { Time, type TimeSize } from '../ui/time';

type RouteLineProps = {
  /** Departure `HH:mm` (null: not published). */
  dep: string | null;
  /** Arrival `HH:mm` (null: not published). */
  arr: string | null;
  depApprox?: boolean;
  arrApprox?: boolean;
  /** Already formatted, e.g. "15 giờ 23 phút" / "15h 23m". */
  duration: string;
  /** `xl` in result rows, `sm` for the mini line in Home's route list. */
  size?: 'xl' | 'sm';
  className?: string;
};

const TIME_SIZE: Record<NonNullable<RouteLineProps['size']>, TimeSize> = { xl: 'xl', sm: 'footnote' };

/**
 * The horizontal line: `19:20 ●──15h23──● 10:43`. Times sit in fixed slots, the segment is a go
 * line between two go dots, and the duration is centred above it. Read as one sentence.
 */
function RouteLine({ dep, arr, depApprox, arrApprox, duration, size = 'xl', className }: RouteLineProps) {
  const { t } = useTranslation();
  const xl = size === 'xl';
  const dot = xl ? 10 : 7;
  const label = t('common.routeLine', {
    dep: dep ?? t('common.noTime'),
    arr: arr ?? t('common.noTime'),
    duration,
  });
  return (
    <View className={cn('flex-row items-center', xl ? 'gap-3' : 'gap-2', className)} accessible accessibilityLabel={label}>
      <Time value={dep} approx={depApprox} size={TIME_SIZE[size]} />
      <View className="flex-1 items-stretch">
        <Text variant="caption" className="text-center text-ink-2" numberOfLines={1}>
          {duration}
        </Text>
        <View className="flex-row items-center">
          <View className="rounded-full bg-go" style={{ width: dot, height: dot }} />
          <View className="flex-1 bg-go" style={{ height: 2 }} />
          <View className="rounded-full bg-go" style={{ width: dot, height: dot }} />
        </View>
        {/* Balances the label so the line sits at the times' centre. */}
        <Text variant="caption" style={{ opacity: 0 }} importantForAccessibility="no" accessibilityElementsHidden>
          {' '}
        </Text>
      </View>
      <Time value={arr} approx={arrApprox} size={TIME_SIZE[size]} align="right" />
    </View>
  );
}

export { RouteLine };
export type { RouteLineProps };
