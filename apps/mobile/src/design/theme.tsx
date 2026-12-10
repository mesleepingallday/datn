import { colorScheme, vars } from 'nativewind';
import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { Platform, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSettings } from '../state/settings';
import { resolveScheme, type Scheme, type ThemePref } from './scheme';
import { cssVars, palettes, type Palette } from './tokens';

/**
 * Dark mode stays off (everything renders light, whatever the setting or the OS) until every
 * screen is on the tokens: unmigrated screens use static colours and would break in dark.
 */
export const DARK_ENABLED = false;

type Theme = {
  /** The stored choice, for the Settings switch. */
  pref: ThemePref;
  setPref(p: ThemePref): void;
  /** The scheme being rendered. */
  scheme: Scheme;
  /** That scheme's tokens in hex, for whatever className cannot style. */
  colors: Palette;
};

const ThemeContext = createContext<Theme | null>(null);

const isWeb = Platform.OS === 'web';

// While dark mode is off, pin native to light at startup rather than in an effect: NativeWind's
// variables follow the Appearance change event, and this gives it time to arrive before the
// splash hides, so a phone in dark mode never paints a frame of dark tokens.
if (!DARK_ENABLED && !isWeb) colorScheme.set('light');

/** Web: switch the `.dark:root` variables ourselves (NativeWind cannot resolve 'system' there). */
function applyWebScheme(scheme: Scheme) {
  colorScheme.set(scheme);
  const root = globalThis.document?.documentElement;
  if (!root) return;
  root.classList.toggle('dark', scheme === 'dark');
  root.style.colorScheme = scheme;
}

/**
 * Applies the theme setting and provides the rendered scheme. Mount inside SettingsProvider.
 * - Native: NativeWind's `colorScheme.set(pref)` overrides Appearance ('system' clears the
 *   override), so react-native's `useColorScheme()` reports the scheme in effect.
 * - Web: `useColorScheme()` is the browser's preference; the scheme is resolved here and set
 *   explicitly, both through NativeWind and on <html> (the `dark` class and `color-scheme`).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { themePref, setThemePref } = useSettings();
  const pref: ThemePref = DARK_ENABLED ? themePref : 'light';
  const system = useColorScheme();
  const scheme = resolveScheme(pref, system);

  useLayoutEffect(() => {
    if (!isWeb) colorScheme.set(pref);
  }, [pref]);

  useLayoutEffect(() => {
    if (isWeb) applyWebScheme(scheme);
  }, [scheme]);

  const value = useMemo<Theme>(
    () => ({ pref: themePref, setPref: setThemePref, scheme, colors: palettes[scheme] }),
    [themePref, setThemePref, scheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

/**
 * Renders a subtree in `scheme`, whatever the app's own scheme: the token variables are set on a
 * wrapping View (NativeWind `vars`, so className colours follow) and `useTheme()` inside reports
 * that scheme's `colors`. For previews such as the kit gallery; the app follows the setting.
 * The View's own className cannot rely on the variables it sets: put backgrounds on a child.
 * Portals and modals render outside the subtree and keep the app's scheme.
 */
export function SchemeScope({
  scheme,
  style,
  children,
}: {
  scheme: Scheme;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const parent = useTheme();
  const value = useMemo<Theme>(() => ({ ...parent, scheme, colors: palettes[scheme] }), [parent, scheme]);
  const variables = useMemo(() => vars(cssVars(scheme)), [scheme]);
  return (
    <ThemeContext.Provider value={value}>
      <View style={[variables, style]}>{children}</View>
    </ThemeContext.Provider>
  );
}
