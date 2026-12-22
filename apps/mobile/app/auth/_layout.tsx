import { Stack } from 'expo-router';
import { useTheme } from '../../src/design/theme';
import { useAuth } from '../../src/state/auth';

// A screen opened directly (a web reload on /auth/email) still has the welcome screen under it.
export const unstable_settings = { anchor: 'index' };

/**
 * The sign-in stack. A person whose account has no name yet (a new phone sign-in) can only reach
 * the name screen: the account exists, so there is nothing to go back to.
 */
export default function AuthLayout() {
  const { colors } = useTheme();
  const { status } = useAuth();
  const needsName = status === 'needs-name';
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Protected guard={!needsName}>
        <Stack.Screen name="index" />
        <Stack.Screen name="email" />
        <Stack.Screen name="register" />
        <Stack.Screen name="phone" />
        <Stack.Screen name="verify" />
        <Stack.Screen name="forgot" />
        <Stack.Screen name="new-password" />
      </Stack.Protected>
      <Stack.Protected guard={needsName}>
        <Stack.Screen name="name" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}
