import { hexToRgb } from './contrast';
import type { Scheme } from './scheme';

/**
 * Design tokens ("lotus on leaf"): the one source of colour, type families, radii and shadow.
 * - className: Tailwind classes use the CSS names (`bg-surface-2`, `text-on-go`). They resolve
 *   through the `--<name>` variables in global.css, which mirror `cssVars()` exactly
 *   (test/tokens.test.ts checks this). The variables switch per scheme, so never use `dark:`.
 * - Everything className cannot reach (SVG fills, map styles, Reanimated/Animated views,
 *   StatusBar, placeholderTextColor, shadows): `useTheme().colors`, the active palette in hex.
 * Pure: no react-native import.
 */

export type Palette = {
  /** Screen background. */
  canvas: string;
  /** Cards, sheets, rows. */
  surface: string;
  /** Inset fills, chips, skeletons. */
  surface2: string;
  /** Separators, idle track. */
  hairline: string;
  /** Primary text. */
  ink: string;
  /** Secondary text. */
  ink2: string;
  /** Placeholders, disabled, large text only (below 4.5:1). */
  ink3: string;
  /** Buttons, links, active tab, your trip segment. */
  go: string;
  /** Text and icons on `go`. */
  onGo: string;
  /** Selected chip, "Fastest" tag, segment wash. */
  goSoft: string;
  /** Bol, brand fields, train-code stubs. Fills only, never text on white. */
  bol: string;
  /** Onboarding field, assistant empty wash. */
  bolSoft: string;
  /** Text on `bol`. */
  onBol: string;
  /** Errors, always with an icon. */
  danger: string;
  /** Delay, estimate caveats: text and icons on `warn-soft` or `surface`. */
  warn: string;
  /** Wash behind a delay status. */
  warnSoft: string;
  /** Text and icons on a solid `warn` fill. */
  onWarn: string;
  /** Wash behind a stopped / incident status. */
  dangerSoft: string;
};

export type TokenKey = keyof Palette;

/** The CSS variable / Tailwind colour name of each token: `--surface-2`, `bg-surface-2`. */
export const cssName: Record<TokenKey, string> = {
  canvas: 'canvas',
  surface: 'surface',
  surface2: 'surface-2',
  hairline: 'hairline',
  ink: 'ink',
  ink2: 'ink-2',
  ink3: 'ink-3',
  go: 'go',
  onGo: 'on-go',
  goSoft: 'go-soft',
  bol: 'bol',
  bolSoft: 'bol-soft',
  onBol: 'on-bol',
  danger: 'danger',
  warn: 'warn',
  warnSoft: 'warn-soft',
  onWarn: 'on-warn',
  dangerSoft: 'danger-soft',
};

const light: Palette = {
  canvas: '#F3F5F4',
  surface: '#FFFFFF',
  surface2: '#E9EEEC',
  hairline: '#DCE2DF',
  ink: '#14201C',
  ink2: '#56635E',
  ink3: '#8A9590',
  go: '#0B6B50',
  onGo: '#FFFFFF',
  goSoft: '#DDF0E8',
  bol: '#F6BACB',
  bolSoft: '#FCE8EE',
  onBol: '#14201C',
  danger: '#C0362C',
  warn: '#9A5B00',
  warnSoft: '#FBEFD9',
  onWarn: '#FFFFFF',
  dangerSoft: '#FBE4E1',
};

const dark: Palette = {
  canvas: '#000000',
  surface: '#141A18',
  surface2: '#1E2623',
  hairline: '#2A3430',
  ink: '#F1F5F3',
  ink2: '#A6B2AD',
  ink3: '#6E7A75',
  go: '#5BD3A4',
  onGo: '#03140E',
  goSoft: '#12352A',
  bol: '#F6BACB',
  bolSoft: '#3A2530',
  onBol: '#14201C',
  danger: '#FF8A80',
  warn: '#F2B45A',
  warnSoft: '#3A2A10',
  onWarn: '#1A1000',
  dangerSoft: '#3A1714',
};

export const palettes: Record<Scheme, Palette> = { light, dark };

/** The scheme's tokens as CSS variables holding RGB triplets: `{ '--canvas': '243 245 244', … }`. */
export function cssVars(scheme: Scheme): Record<string, string> {
  const palette = palettes[scheme];
  return Object.fromEntries(
    (Object.keys(cssName) as TokenKey[]).map((key) => [`--${cssName[key]}`, hexToRgb(palette[key]).join(' ')]),
  );
}

/** Be Vietnam Pro families, loaded in app/_layout.tsx; tailwind.config.cjs `fontFamily` uses the same names. */
export const fonts = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
  extrabold: 'BeVietnamPro_800ExtraBold',
} as const;

/** Corner radii by hierarchy (Tailwind `rounded-sheet|card|control`); chips and pills use `rounded-full`. */
export const radius = { sheet: 28, card: 20, control: 14 } as const;

/** The one shadow, only for floating things (the chat button, sheets, the chat window). Spread into a style. */
export const shadow = {
  shadowColor: '#000000',
  shadowOpacity: 0.16,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 4 },
  elevation: 8,
} as const;
