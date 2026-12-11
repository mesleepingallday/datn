import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Mascot } from '../mascot/Mascot';
import { Text } from '../ui/text';

/** Bol's header: the avatar, "Bol", and where the answers come from. `actions` sit on the right. */
export function AssistantHeader({ actions }: { actions?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View className="min-h-16 flex-row items-center gap-3 border-hairline border-b bg-surface py-2 pr-2 pl-4">
      <Mascot pose="avatar" size={40} />
      <View className="flex-1">
        <Text variant="headline" accessibilityRole="header">
          {t('assistant.name')}
        </Text>
        <Text variant="footnote" className="text-ink-2">
          {t('assistant.subtitle')}
        </Text>
      </View>
      {actions}
    </View>
  );
}
