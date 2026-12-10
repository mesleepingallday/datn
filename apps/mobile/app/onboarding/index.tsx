import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Onboarding step 1 (placeholder): what the app is, then Continue. */
export default function WelcomeStep() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-canvas px-5" style={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}>
      <View className="flex-1 justify-center gap-3">
        <Text className="font-bold text-3xl text-ink" accessibilityRole="header">
          {t('app.name')}
        </Text>
        <Text className="text-base text-ink-2">{t('onboarding.tagline')}</Text>
      </View>
      <Pressable
        className="min-h-12 items-center justify-center rounded-control bg-go px-4 active:opacity-80"
        onPress={() => router.push('/onboarding/meet')}
        accessibilityRole="button"
      >
        <Text className="font-semibold text-base text-on-go">{t('onboarding.continue')}</Text>
      </Pressable>
    </View>
  );
}
