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
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { forgetGone, isGone, OFFLINE_MAX_AGE_MS } from '../src/lib/offline-cache';
import { persistOptions } from '../src/state/offline-cache';
import { ThemeProvider as NavThemeProvider, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { AuthProvider, useAuth } from '../src/state/auth';
import { homeFor, pastGate, routeFor } from '../src/lib/auth-route';
import { ChatBubble } from '../src/components/ChatBubble';
import { LiveBanner } from '../src/components/LiveBanner';
import { navThemes } from '../src/design/nav-theme';
import { ThemeProvider, useTheme } from '../src/design/theme';
import { ChatProvider } from '../src/state/chat';
import { FollowsProvider } from '../src/state/follows';
import { LiveProvider } from '../src/state/live';
import { useSystemNotifications } from '../src/state/notifications';
import { SearchDraftProvider } from '../src/state/search-draft';
import { GateOverlay } from '../src/components/onboarding/GateOverlay';
import { GateProvider } from '../src/state/gate';
import { BoardingReminders } from '../src/state/reminders';
import { SettingsProvider, useSettings } from '../src/state/settings';

SplashScreen.preventAutoHideAsync().catch(() => {});

// The tabs sit under any screen opened directly (e.g. /train/SE1), so Back lands on Home.
export const unstable_settings = { anchor: '(tabs)' };

/**
 * Three states, each with its own screens (spec 7.1): not onboarded sees onboarding; onboarded but
 * signed out (or signed in with no name yet) sees the sign-in stack; signed in sees the app. A
 * guarded screen renders a redirect instead of itself, so first run never paints Home, and a flip
 * drops the other side from the stack (no Back into onboarding or sign-in). Settings > Server is
 * reachable signed out, so a wrong server address can be fixed; the privacy page is open to all.
 */
function RootStack() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { onboarded } = useSettings();
  const { status } = useAuth();
  const route = routeFor({ onboarded, status });
  const home = homeFor(route);
  const inApp = route === 'app';
  const back = { headerShown: true, headerBackTitle: t('common.back') };
  // Fonts and settings are ready here; a tapped notification waits until the app itself is on screen.
  useSystemNotifications(pastGate(route, usePathname()));
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
        <Stack.Protected guard={inApp} redirectTo={home}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="results" options={{ ...back, title: t('results.title') }} />
          <Stack.Screen name="train/[code]" />
          <Stack.Screen name="incident/[id]" />
          <Stack.Screen name="station/[code]" />
          <Stack.Screen name="pick-station" options={{ ...back, animation: 'slide_from_bottom' }} />
          <Stack.Screen name="settings/index" options={{ ...back, title: t('settings.title') }} />
          <Stack.Screen name="settings/account" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'auth' || route === 'name'} redirectTo={home}>
          <Stack.Screen name="auth" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={onboarded} redirectTo="/onboarding">
          <Stack.Screen name="settings/server" options={{ ...back, title: t('settings.server') }} />
          <Stack.Screen name="privacy" />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded} redirectTo={inApp ? '/' : '/auth'}>
          <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
        </Stack.Protected>
      </Stack>
      {inApp ? (
        <>
          <ChatBubble />
          <LiveBanner />
          <BoardingReminders />
        </>
      ) : null}
    </>
  );
}

/** The app itself. Mounts once both the fonts and the stored settings are ready, then drops the splash. */
function ThemedApp({ client }: { client: QueryClient }) {
  const { scheme } = useTheme();
  const { status } = useAuth();
  // No screens until the session is known: a guard would send a cold-start link (or a tapped
  // notification) to sign-in and then Home. Latched, so a later re-check never unmounts the app.
  const [sessionKnown, setSessionKnown] = useState(status !== 'loading');
  if (!sessionKnown && status !== 'loading') setSessionKnown(true);
  // The splash stays up until the session is known (the cached one, offline, comes back at once).
  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync().catch(() => {});
  }, [status]);
  return (
    <NavThemeProvider value={navThemes[scheme]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
        <FollowsProvider>
          <LiveProvider>
            <ChatProvider>
              <SearchDraftProvider>
                <GateProvider>
                  {sessionKnown ? <RootStack /> : null}
                  <GateOverlay />
                </GateProvider>
                <PortalHost />
              </SearchDraftProvider>
            </ChatProvider>
          </LiveProvider>
        </FollowsProvider>
      </PersistQueryClientProvider>
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({
        queryCache: new QueryCache({ onError: forgetGone }),
        // gcTime at least the saved cache's max age, or restored queries are dropped after 5 minutes.
        defaultOptions: { queries: { networkMode: 'always', gcTime: OFFLINE_MAX_AGE_MS, retry: (failures, error) => failures < 3 && !isGone(error) } },
      }),
  );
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
        <ThemeProvider>
          <AuthProvider>{fontsReady ? <ThemedApp client={client} /> : null}</AuthProvider>
        </ThemeProvider>
      </SettingsProvider>
    </KeyboardProvider>
  );
}
