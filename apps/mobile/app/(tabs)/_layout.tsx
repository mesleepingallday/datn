import { BottomTabBar, Tabs } from 'expo-router/js-tabs';
import { House, Map, Radar } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBarHeightReporter } from '../../src/components/ChatBubble';
import { Sidebar } from '../../src/components/shell/Sidebar';
import { tabIcon } from '../../src/components/shell/TabIcon';
import { useTheme } from '../../src/design/theme';
import { fonts } from '../../src/design/tokens';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';

// Pill (32) + gap + label (16) + padding. An explicit height, and labels always below the icon:
// the stock bar is 49 dp (32 dp with labels beside the icon at tablet widths), which clipped the
// web labels.
const BAR_HEIGHT = 70;

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const expanded = useBreakpoint() === 'expanded';
  return (
    <Tabs
      // Lets the floating chat button clear the tab bar, whatever tabs there are.
      screenLayout={({ children }) => <TabBarHeightReporter>{children}</TabBarHeightReporter>}
      // Keep the stock bar below expanded: the chat keyboard fix relies on its insets and height context.
      tabBar={(props) => (expanded ? <Sidebar {...props} /> : <BottomTabBar {...props} />)}
      screenOptions={{
        tabBarPosition: expanded ? 'left' : 'bottom',
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarActiveTintColor: colors.go,
        tabBarInactiveTintColor: colors.ink2,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.hairline,
          height: BAR_HEIGHT + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 10,
        },
        tabBarItemStyle: { gap: 2 },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t('tabs.home'), headerTitle: t('search.title'), tabBarIcon: tabIcon(House) }}
      />
      <Tabs.Screen name="track" options={{ title: t('tabs.track'), tabBarIcon: tabIcon(Radar) }} />
      <Tabs.Screen
        name="assistant"
        options={{ title: t('tabs.assistant'), headerShown: false, tabBarIcon: tabIcon('bol') }}
      />
      <Tabs.Screen name="map" options={{ title: t('tabs.map'), tabBarIcon: tabIcon(Map) }} />
    </Tabs>
  );
}
