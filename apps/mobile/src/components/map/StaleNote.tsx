import { CloudOff, RotateCcw } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { vnTime } from '../../lib/live-format';
import { cn } from '../../lib/utils';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

/** What is shown is no longer live: the moment it is from, and a way to ask again. */
export type Stale = { at: Date; onRetry(): void };

export function StaleNote({ stale, className }: { stale: Stale; className?: string }) {
  const { t } = useTranslation();
  return (
    <View className={cn('flex-row items-center gap-2', className)}>
      <Icon as={CloudOff} size={16} className="text-warn" />
      <Text variant="footnote" className="flex-1 text-warn" accessibilityLiveRegion="polite">
        {t('map.trainsStale', { time: vnTime(stale.at.toISOString()) })}
      </Text>
      <Tap
        ring="inside"
        className="h-11 w-11 items-center justify-center rounded-control web:hover:bg-surface-2 active:bg-surface-2"
        accessibilityRole="button"
        accessibilityLabel={t('common.retry')}
        onPress={stale.onRetry}
      >
        <Icon as={RotateCcw} size={20} className="text-go" />
      </Tap>
    </View>
  );
}
