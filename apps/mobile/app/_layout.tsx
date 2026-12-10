import '../global.css';
import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider as NavThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { ChatBubble } from '../src/components/ChatBubble';
import { navThemes } from '../src/design/nav-theme';
import { ThemeProvider, useTheme } from '../src/design/theme';
import { ChatProvider } from '../src/state/chat';
import { SettingsProvider } from '../src/state/settings';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootStack() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
        <Stack.Screen
          name="results"
          options={{ headerShown: true, title: t('results.title'), headerBackTitle: t('common.back') }}
        />
      </Stack>
      <ChatBubble />
    </>
  );
}

/** The app itself. Mounts once both the fonts and the stored settings are ready, then drops the splash. */
function ThemedApp({ client }: { client: QueryClient }) {
  const { scheme } = useTheme();
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <NavThemeProvider value={navThemes[scheme]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <QueryClientProvider client={client}>
        <ChatProvider>
          <RootStack />
          <PortalHost />
        </ChatProvider>
      </QueryClientProvider>
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { networkMode: 'always' } } }));
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_800ExtraBold,
  });
  const fontsReady = fontsLoaded || fontError != null;

  // Settings are read while the fonts load; SettingsProvider renders nothing until its read is done.
  return (
    <KeyboardProvider>
      <SettingsProvider>
        <ThemeProvider>{fontsReady ? <ThemedApp client={client} /> : null}</ThemeProvider>
      </SettingsProvider>
    </KeyboardProvider>
  );
}
