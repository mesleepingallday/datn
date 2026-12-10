const { hairlineWidth } = require('nativewind/theme');

/** A design token (src/design/tokens.ts): its RGB triplet lives in global.css, so `/opacity` modifiers work. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  // The token variables switch with `.dark:root` (set by src/design/theme.tsx). NativeWind web
  // throws "Cannot manually set color scheme" with 'media'. Never write `dark:` variants.
  darkMode: 'class',
  content: { relative: true, files: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'] },
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Design tokens. Note `border-hairline` sets both the hairline width (below) and this colour.
        canvas: token('canvas'),
        surface: token('surface'),
        'surface-2': token('surface-2'),
        hairline: token('hairline'),
        ink: token('ink'),
        'ink-2': token('ink-2'),
        'ink-3': token('ink-3'),
        go: token('go'),
        'on-go': token('on-go'),
        'go-soft': token('go-soft'),
        bol: token('bol'),
        'bol-soft': token('bol-soft'),
        'on-bol': token('on-bol'),
        danger: token('danger'),
        // RNR semantic names, pointed at the tokens.
        background: token('canvas'),
        foreground: token('ink'),
        primary: { DEFAULT: token('go'), foreground: token('on-go') },
        secondary: { DEFAULT: token('surface-2'), foreground: token('ink') },
        destructive: { DEFAULT: token('danger'), foreground: '#FFFFFF' },
        muted: { DEFAULT: token('surface-2'), foreground: token('ink-2') },
        accent: { DEFAULT: token('go-soft'), foreground: token('ink') },
        card: { DEFAULT: token('surface'), foreground: token('ink') },
        border: token('hairline'),
        input: token('hairline'),
        ring: token('go'),
        // Legacy departure-board palette, static (not themed): the chat uses it until it is restyled.
        navy: '#0A2E5C',
        livery: '#F2C230',
        ballast: '#EEF1F4',
        sleeper: '#FFFFFF',
        platform: '#5B6878',
      },
      fontFamily: {
        sans: ['BeVietnamPro_400Regular'],
        medium: ['BeVietnamPro_500Medium'],
        semibold: ['BeVietnamPro_600SemiBold'],
        bold: ['BeVietnamPro_700Bold'],
        extrabold: ['BeVietnamPro_800ExtraBold'],
      },
      // `font-medium` etc. also match fontWeight; pinning those to 400 lets the family alone pick
      // the weight, so it is never synthesised.
      fontWeight: { medium: '400', semibold: '400', bold: '400', extrabold: '400' },
      // Standard size keys only, so tailwind-merge (`cn`) keeps a size and a colour together.
      // xs caption, sm footnote, base body, lg headline, 2xl title, 3xl Time XL, 4xl large title;
      // xl is the legacy chat title until the chat is restyled.
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['13px', '18px'],
        base: ['16px', '24px'],
        lg: ['17px', '22px'],
        xl: ['20px', '28px'],
        '2xl': ['22px', '28px'],
        '3xl': ['28px', '32px'],
        '4xl': ['34px', { lineHeight: '41px', letterSpacing: '-0.4px' }],
      },
      borderRadius: { sheet: '28px', card: '20px', control: '14px' },
      borderWidth: { hairline: hairlineWidth() },
    },
  },
  plugins: [],
};
