const { hairlineWidth } = require('nativewind/theme');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class', // app is light-only; NativeWind web throws "Cannot manually set color scheme" with 'media'
  content: { relative: true, files: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'] },
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Departure-board palette
        navy: '#0A2E5C',
        livery: '#F2C230',
        ballast: '#EEF1F4',
        sleeper: '#FFFFFF',
        ink: '#14202E',
        platform: '#5B6878',
        signal: '#B3261E',
        // RNR semantic colors (CSS vars in global.css)
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(0 0% 100%)' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
      },
      fontFamily: {
        sans: ['BeVietnamPro_400Regular'],
        medium: ['BeVietnamPro_500Medium'],
        semibold: ['BeVietnamPro_600SemiBold'],
        bold: ['BeVietnamPro_700Bold'],
      },
      // Family key alone selects the weight; avoid Tailwind adding a synthetic font-weight.
      // Type scale: 13 / 16 (body, 24) / 20 / 28.
      fontSize: { sm: ['13px', '18px'], base: ['16px', '24px'], xl: ['20px', '28px'], '3xl': ['28px', '34px'] },
      fontWeight: { medium: '400', semibold: '400', bold: '400' },
      borderWidth: { hairline: hairlineWidth() },
    },
  },
  plugins: [],
};
