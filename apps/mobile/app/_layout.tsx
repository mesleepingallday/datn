import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChatBubble } from '../src/components/ChatBubble';
import { ChatProvider } from '../src/state/chat';
import { SettingsProvider } from '../src/state/settings';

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
  return (
    <SettingsProvider>
      <QueryClientProvider client={client}>
        <ChatProvider>
          <RootStack />
        </ChatProvider>
      </QueryClientProvider>
    </SettingsProvider>
  );
}
