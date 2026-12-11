import { vnToday, type LocalDate } from '@vr/core';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Settings } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AskBolPill } from '../../src/components/home/AskBolPill';
import { RouteList } from '../../src/components/home/RouteList';
import { SearchCard } from '../../src/components/home/SearchCard';
import { Button } from '../../src/components/ui/button';
import { contentClassName, Screen } from '../../src/components/ui/screen';
import { ScreenHeader } from '../../src/components/ui/screen-header';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';

/** Today in Vietnam, refreshed when the app comes back to the foreground (it may be a new day). */
function useVnToday(): LocalDate {
  const [today, setToday] = useState(vnToday);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setToday(vnToday());
    });
    return () => sub.remove();
  }, []);
  return today;
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const wide = useBreakpoint() === 'expanded';
  const today = useVnToday();

  const search = (
    <View className="gap-4">
      <SearchCard today={today} />
      <AskBolPill />
    </View>
  );
  const routes = <RouteList today={today} />;

  return (
    <Screen>
      <Tabs.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerClassName={contentClassName(wide)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          title={t('home.title')}
          actions={
            <Button
              variant="ghost"
              size="icon"
              icon={Settings}
              onPress={() => router.push('/settings')}
              accessibilityLabel={t('home.settings')}
            />
          }
        />
        {wide ? (
          <View className="flex-row items-start gap-8 pt-3">
            <View className="flex-1">{search}</View>
            <View className="flex-1">{routes}</View>
          </View>
        ) : (
          <View className="gap-7 pt-3">
            {search}
            {routes}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
