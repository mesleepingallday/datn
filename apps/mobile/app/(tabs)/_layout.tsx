import { Tabs } from 'expo-router';
import { Map, MessageSquareText, Search, Settings } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { type ColorValue, View } from 'react-native';
import { chat } from '../../src/theme';


function tabIcon(Glyph: LucideIcon) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: 20,
            height: 3,
            borderRadius: 2,
            marginBottom: 3,
            backgroundColor: focused ? chat.liveryYellow : 'transparent',
          }}
        />
        <Glyph size={22} color={color} />
      </View>
    );
  };
}

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: chat.railNavy,
        tabBarInactiveTintColor: chat.platform,
        tabBarStyle: { backgroundColor: '#FFFFFF' },
        tabBarLabelStyle: { fontFamily: 'BeVietnamPro_500Medium', fontSize: 12 },
        headerTitleStyle: { fontFamily: 'BeVietnamPro_600SemiBold', color: chat.ink },
      }}
    >
      <Tabs.Screen
        name="assistant"
        options={{ title: t('tabs.assistant'), headerShown: false, tabBarIcon: tabIcon(MessageSquareText) }}
      />
      <Tabs.Screen name="search" options={{ title: t('tabs.search'), tabBarIcon: tabIcon(Search) }} />
      <Tabs.Screen name="map" options={{ title: t('tabs.map'), tabBarIcon: tabIcon(Map) }} />
      <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: tabIcon(Settings) }} />
    </Tabs>
  );
}
