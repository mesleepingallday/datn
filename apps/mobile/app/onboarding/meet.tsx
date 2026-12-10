import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../../src/state/settings';

/**
 * Onboarding step 2 (placeholder): Get started marks onboarding done. The root layout's guard then
 * replaces onboarding with Home, so there is no Back into it.
 */
export default function MeetStep() {
  const { t } = useTranslation();
  const { setOnboarded } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-canvas px-5" style={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}>
      <View className="flex-1 justify-center gap-3">
        <Text className="font-bold text-3xl text-ink" accessibilityRole="header">
          {t('onboarding.meetTitle')}
        </Text>
      </View>
      <Pressable
        className="min-h-12 items-center justify-center rounded-control bg-go px-4 active:opacity-80"
        onPress={() => setOnboarded(true)}
        accessibilityRole="button"
      >
        <Text className="font-semibold text-base text-on-go">{t('onboarding.getStarted')}</Text>
      </Pressable>
    </View>
  );
}
