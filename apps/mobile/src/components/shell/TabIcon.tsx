import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { Circle } from 'react-native-svg';
import { useTheme } from '../../design/theme';
import { ArchShape } from '../brand/ArchShape';

/** What a tab shows: a lucide glyph, or `'bol'` for the assistant's arch with Bol's eyes. */
type TabGlyph = LucideIcon | 'bol';

function BolGlyph({ color }: { color: string }) {
  return (
    <ArchShape width={18} height={20} color={color} strokeWidth={2} open>
      <Circle cx={6.6} cy={8.6} r={1.5} fill={color} />
      <Circle cx={11.4} cy={8.6} r={1.5} fill={color} />
    </ArchShape>
  );
}

/**
 * A tab's icon: `go` on a `go-soft` pill when focused, `ink-2` otherwise. Shared by the bottom
 * bar and the sidebar, so a new tab needs only `tabBarIcon: tabIcon(Glyph)`.
 * Inline styles (not className): the tab bar renders it inside its own views.
 */
function TabIcon({ glyph, focused }: { glyph: TabGlyph; focused: boolean }) {
  const { colors } = useTheme();
  const color = focused ? colors.go : colors.ink2;
  const Glyph = glyph;
  return (
    <View
      style={{
        width: 56,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? colors.goSoft : 'transparent',
      }}
    >
      {Glyph === 'bol' ? <BolGlyph color={color} /> : <Glyph size={24} color={color} />}
    </View>
  );
}

/** `tabBarIcon` for a screen's options. */
function tabIcon(glyph: TabGlyph) {
  return function TabBarIcon({ focused }: { focused: boolean }) {
    return <TabIcon glyph={glyph} focused={focused} />;
  };
}

export { TabIcon, tabIcon };
export type { TabGlyph };
