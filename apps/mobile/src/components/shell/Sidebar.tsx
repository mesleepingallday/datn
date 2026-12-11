import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Settings } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../design/theme';
import { cn } from '../../lib/utils';
import { ArchShape } from '../brand/ArchShape';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { TabIcon } from './TabIcon';

const SIDEBAR_WIDTH = 256;

function SidebarItem({
  label,
  focused,
  icon,
  onPress,
  onLongPress,
  role = 'tab',
}: {
  label: string;
  focused: boolean;
  icon: ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  role?: 'tab' | 'link';
}) {
  return (
    <Tap
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      onLongPress={onLongPress}
      className={cn(
        'min-h-12 flex-row items-center gap-2 rounded-control px-1 py-1',
        focused ? 'bg-go-soft' : 'active:bg-surface-2 web:hover:bg-surface-2',
      )}
    >
      {icon}
      <Text variant="headline" className={cn('flex-1', focused ? 'text-go' : 'text-ink-2')} numberOfLines={2}>
        {label}
      </Text>
    </Tap>
  );
}

/**
 * The expanded-width (>=1024) navigation: brand mark, one row per tab (any number, in route
 * order) and Settings at the foot. The press logic mirrors the stock BottomTabBar.
 */
export function Sidebar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View
      role="navigation"
      className="border-r border-hairline bg-surface px-3"
      style={{ width: SIDEBAR_WIDTH, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }}
    >
      <View className="mb-6 flex-row items-center gap-3 px-2">
        <ArchShape width={28} height={32} color={colors.go} strokeWidth={2.5} open />
        <Text variant="headline" className="flex-1" numberOfLines={3}>
          {t('app.name')}
        </Text>
      </View>
      <View role="tablist" className="flex-1 gap-1">
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const descriptor = descriptors[route.key];
          if (!descriptor) return null;
          const { options } = descriptor;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          const onLongPress = () => {
            emitter.emit({ type: 'tabLongPress', target: route.key });
          };
          const icon = options.tabBarIcon?.({ focused, color: focused ? colors.go : colors.ink2, size: 24 });
          return (
            <SidebarItem
              key={route.key}
              label={label}
              focused={focused}
              icon={icon}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
      <View className="border-t border-hairline pt-3">
        <SidebarItem
          role="link"
          label={t('tabs.settings')}
          focused={false}
          icon={<TabIcon glyph={Settings} focused={false} />}
          onPress={() => router.push('/settings')}
        />
      </View>
    </View>
  );
}
