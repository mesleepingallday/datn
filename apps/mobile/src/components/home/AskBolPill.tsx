import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { hairlineBorder } from '../ui/divider';
import { Mascot } from '../mascot/Mascot';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';

/** Bol's avatar and a sample question; opens the Assistant tab with the composer focused. */
export function AskBolPill() {
  const { t } = useTranslation();
  return (
    <Tap
      className="min-h-14 flex-row items-center gap-3 rounded-full border-hairline bg-surface py-2 pl-2 pr-5 web:hover:bg-surface-2 active:bg-surface-2"
      style={hairlineBorder}
      // A fresh nonce each time, so the assistant focuses its composer even when already mounted.
      onPress={() => router.push({ pathname: '/assistant', params: { compose: String(Date.now()) } })}
      accessibilityRole="button"
      accessibilityLabel={t('home.askBolLabel')}
    >
      <Mascot pose="avatar" size={40} />
      <Text className="flex-1 text-ink-2" numberOfLines={2}>
        {t('home.askBol')}
      </Text>
    </Tap>
  );
}
