# 4. Design tokens as CSS variables, a hex palette for the rest, and class-based dark mode

Date: 2026-12-11

## Status

Accepted.

## Context

The redesign (`docs/superpowers/specs/2026-12-11-redesign-design.md`) needs one colour system that works in light and dark, on Android and on the web, across NativeWind 4.2 (Tailwind classes), react-native-svg, MapLibre and leaflet styles, and Reanimated views. Some of these take a className; many only take a colour value. The app must follow the OS setting by default and let the passenger choose Hệ thống / Sáng / Tối in Settings.

NativeWind 4.2.7 (react-native-css-interop 0.2.7) has two dark-mode strategies. `darkMode: 'media'` throws "Cannot manually set color scheme" on web as soon as the app sets a scheme. With `darkMode: 'class'`, `colorScheme.set('system')` does nothing useful on web.

## Decision

1. **One token table** (`apps/mobile/src/design/tokens.ts`): 14 semantic colours (canvas, surface, surface-2, hairline, ink, ink-2, ink-3, go, on-go, go-soft, bol, bol-soft, on-bol, danger), each with a light and a dark value, plus fonts, radii and the single floating shadow.
2. **CSS variables for className.** `global.css` holds the tokens as RGB triplets in `:root` and `.dark:root`. `tailwind.config.cjs` maps each class name to `rgb(var(--name) / <alpha-value>)`, so `bg-surface text-ink` switch with the scheme and `/opacity` modifiers still work. Components never write `dark:` variants. A test keeps `global.css` and `tokens.ts` in step.
3. **A hex palette for everything else.** `useTheme()` returns `{ pref, setPref, scheme, colors }`, where `colors` is the current scheme's tokens in hex. It is used for SVG fills, map styles, Reanimated / Animated / keyboard-controller views (whose className is dropped on web), `placeholderTextColor`, shadows and the StatusBar. Components never hard-code hex.
4. **Class-based dark mode, resolved by hand on web.**
   - Native: `colorScheme.set(pref)` overrides `Appearance`; 'system' clears the override.
   - Web: the app resolves the scheme itself (`useColorScheme()` reports the browser's `prefers-color-scheme`), calls `colorScheme.set('light' | 'dark')`, and toggles the `dark` class and `color-scheme` on `<html>`. No `@media (prefers-color-scheme)` CSS.
   - The preference is stored as `vr.theme`; choosing Hệ thống deletes it.
5. **`cn()` knows the config.** tailwind-merge is extended so the weight families (`font-medium` … `font-extrabold`, which pick a Be Vietnam Pro family; weights are pinned to 400) replace `font-sans`, and `rounded-card/control/sheet` replace other radii.

## Considered options

- **`darkMode: 'media'`.** Follows the OS with no code, but throws on web once a manual choice is set, and cannot honour the in-app setting. Rejected.
- **Hex everywhere through `useTheme()` and inline styles.** Works on every surface, but loses Tailwind, re-renders every styled component on a scheme change, and makes the kit verbose. Kept only for the surfaces that cannot take a className.
- **`dark:` variants per component.** Doubles every colour class and lets screens drift from the token table. Rejected.

## Consequences

- A new colour means a row in `tokens.ts` and in `global.css`; the token test fails if they disagree.
- Two ways to read a colour exist (class or `useTheme().colors`); the rule for which to use is the list in point 3.
- The web needs the small resolution step in `src/design/theme.tsx`; removing it brings back the NativeWind error.
- `DARK_ENABLED` in `src/design/theme.tsx` can force light everywhere (and hides the Settings row) if a regression is found late.
