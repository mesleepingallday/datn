import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, hexToRgb, relativeLuminance } from '../src/design/contrast';
import type { Scheme } from '../src/design/scheme';
import { cssName, cssVars, palettes, type TokenKey } from '../src/design/tokens';

const ROOT = join(__dirname, '..');
const css = readFileSync(join(ROOT, 'global.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The custom properties declared in the block whose selector is exactly `selector`. */
function declarations(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blocks = [...css.matchAll(new RegExp(`(?:^|[\\s{};])${escaped}\\s*\\{([^}]*)\\}`, 'g'))];
  expect(blocks.length, `${selector} blocks in global.css`).toBe(1);
  return Object.fromEntries(
    [...blocks[0]![1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()]),
  );
}

describe('global.css mirrors tokens.ts', () => {
  it(':root holds the light triplets', () => {
    expect(declarations(':root')).toEqual(cssVars('light'));
  });
  it('.dark:root holds the dark triplets', () => {
    expect(declarations('.dark:root')).toEqual(cssVars('dark'));
  });
  it('switches only by class, never by media query', () => {
    expect(css).not.toMatch(/prefers-color-scheme/);
  });
  it('cssVars are "R G B" triplets named after the tokens', () => {
    expect(cssVars('light')['--surface-2']).toBe('233 238 236');
    expect(cssVars('dark')['--on-go']).toBe('3 20 14');
    expect(Object.keys(cssVars('light'))).toEqual(Object.values(cssName).map((n) => `--${n}`));
  });
});

describe('tailwind.config.cjs', () => {
  const require = createRequire(join(ROOT, 'package.json'));
  const resolveConfig = require('tailwindcss/resolveConfig') as (c: unknown) => { theme: Record<string, any> };
  const theme = resolveConfig(require('./tailwind.config.cjs')).theme;
  const flat = (o: Record<string, unknown>, prefix = ''): [string, string][] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'object' && v !== null
        ? flat(v as Record<string, unknown>, k === 'DEFAULT' ? prefix : `${prefix}${k}-`)
        : [[`${prefix}${k}`.replace(/-DEFAULT$/, ''), String(v)] as [string, string]],
    );
  const colors = new Map(flat(theme.colors));

  it('has a colour class for every token, backed by its variable', () => {
    for (const name of Object.values(cssName)) {
      expect(colors.get(name), name).toBe(`rgb(var(--${name}) / <alpha-value>)`);
    }
  });
  it('only references variables global.css defines', () => {
    const defined = new Set(Object.keys(cssVars('light')));
    const used = [...colors.values()].flatMap((v) => [...v.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]!));
    expect(used.length).toBeGreaterThan(Object.keys(cssName).length);
    for (const name of used) expect(defined.has(name), name).toBe(true);
  });
  it('points the RNR names at the tokens', () => {
    expect(colors.get('background')).toBe(colors.get('canvas'));
    expect(colors.get('foreground')).toBe(colors.get('ink'));
    expect(colors.get('primary')).toBe(colors.get('go'));
    expect(colors.get('primary-foreground')).toBe(colors.get('on-go'));
    expect(colors.get('border')).toBe(colors.get('hairline'));
    expect(colors.get('destructive')).toBe(colors.get('danger'));
    expect(colors.has('signal')).toBe(false);
  });
  it('uses the real font families, never synthetic weights', () => {
    expect(theme.fontFamily.extrabold).toEqual(['BeVietnamPro_800ExtraBold']);
    for (const w of ['medium', 'semibold', 'bold', 'extrabold']) expect(theme.fontWeight[w], w).toBe('400');
  });
});

describe('contrast', () => {
  it('matches the WCAG reference values', () => {
    expect(hexToRgb('#0B6B50')).toEqual([11, 107, 80]);
    expect(hexToRgb('#abc')).toEqual([170, 187, 204]);
    expect(() => hexToRgb('green')).toThrow();
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 6);
    expect(relativeLuminance('#000000')).toBe(0);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 6);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 6);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#0B6B50', '#0B6B50')).toBe(1);
  });

  // ink-3 is exempt: placeholders, disabled and large text only.
  const pairs: [fg: TokenKey, bg: TokenKey][] = [
    ['ink', 'canvas'],
    ['ink', 'surface'],
    ['ink2', 'surface'],
    ['onGo', 'go'],
    ['onBol', 'bol'],
    ['go', 'goSoft'],
    ['warn', 'warnSoft'],
    ['warn', 'surface'],
    ['danger', 'dangerSoft'],
    ['danger', 'surface'],
    ['onWarn', 'warn'],
  ];
  for (const scheme of ['light', 'dark'] as Scheme[]) {
    for (const [fg, bg] of pairs) {
      it(`${scheme}: ${cssName[fg]} on ${cssName[bg]} is at least 4.5:1`, () => {
        const p = palettes[scheme];
        expect(contrastRatio(p[fg], p[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
