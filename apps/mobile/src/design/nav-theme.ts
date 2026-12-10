import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import type { Scheme } from './scheme';
import { fonts, palettes } from './tokens';

// Each family carries its own weight; 'normal' keeps the platform from synthesising bold.
const navFonts: Theme['fonts'] = {
  regular: { fontFamily: fonts.regular, fontWeight: 'normal' },
  medium: { fontFamily: fonts.medium, fontWeight: 'normal' },
  bold: { fontFamily: fonts.semibold, fontWeight: 'normal' },
  heavy: { fontFamily: fonts.bold, fontWeight: 'normal' },
};

function navTheme(scheme: Scheme): Theme {
  const c = palettes[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark: scheme === 'dark',
    colors: {
      primary: c.go,
      background: c.canvas,
      card: c.surface,
      text: c.ink,
      border: c.hairline,
      notification: c.danger,
    },
    fonts: navFonts,
  };
}

/** Navigation themes (headers, tab bar, screen backgrounds) built from the tokens, per scheme. */
export const navThemes: Record<Scheme, Theme> = { light: navTheme('light'), dark: navTheme('dark') };
