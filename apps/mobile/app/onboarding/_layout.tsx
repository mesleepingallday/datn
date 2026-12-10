import { Stack } from 'expo-router';
import { useTheme } from '../../src/design/theme';

// Step 1 stays under step 2 even when /onboarding/meet is opened directly (e.g. a web reload).
export const unstable_settings = { anchor: 'index' };

/** Onboarding: step 1 (index) then step 2 (meet). The root layout's guard decides when it shows. */
export default function OnboardingLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }} />;
}
