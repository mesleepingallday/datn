import { Crosshair, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../design/theme';
import { shadow } from '../../design/tokens';
import { Icon } from '../ui/icon';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

const ENDED_MS = 8000;

type FollowPillProps = {
  /** The code of the train the map follows. */
  code: string | null;
  /** The code of the train that went from the map while it was followed. */
  ended: string | null;
  onStop(): void;
  onEndedSeen(): void;
  top: number;
};

/** "Đang bám theo SE7", which a press stops; for a while after the train went from the map, that it has. */
export function FollowPill({ code, ended, onStop, onEndedSeen, top }: FollowPillProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(onEndedSeen, ENDED_MS);
    return () => clearTimeout(timer);
  }, [ended, onEndedSeen]);
  if (!code && !ended) return null;
  const text = code ? t('map.following', { code }) : t('map.followEnded', { code: ended });
  return (
    <Tap
      className="absolute left-3 min-h-11 max-w-[240px] flex-row items-center gap-2 rounded-control py-2 pl-3 pr-2 web:hover:opacity-90 active:opacity-80"
      style={[shadow, { top, backgroundColor: colors.surface }]}
      accessibilityRole="button"
      accessibilityLabel={`${text}. ${code ? t('map.followStop') : t('common.close')}`}
      accessibilityLiveRegion="polite"
      onPress={code ? onStop : onEndedSeen}
    >
      {code ? <Icon as={Crosshair} size={18} className="text-go" /> : null}
      <Text variant="footnote" className="shrink font-medium">
        {text}
      </Text>
      <View className="shrink-0">
        <Icon as={X} size={18} className="text-ink-2" />
      </View>
    </Tap>
  );
}
