import '../global.css';
import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { ChatBubble } from '../src/components/ChatBubble';
import { ChatProvider } from '../src/state/chat';
import { SettingsProvider } from '../src/state/settings';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootStack() {
  const { t } = useTranslation();
  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen
          name="results"
          options={{ headerShown: true, title: t('results.title'), headerBackTitle: t('common.back') }}
        />
      </Stack>
      <ChatBubble />
    </>
  );
}

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { networkMode: 'always' } } }));
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
  });
  const fontsReady = fontsLoaded || fontError != null;
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);
  if (!fontsReady) return null;

  return (
    <KeyboardProvider>
      <SettingsProvider>
        <QueryClientProvider client={client}>
          <ChatProvider>
            <RootStack />
          </ChatProvider>
        </QueryClientProvider>
      </SettingsProvider>
      <PortalHost />
    </KeyboardProvider>
  );
}
