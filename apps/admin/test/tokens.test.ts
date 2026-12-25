import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const mobile = read('..', '..', 'mobile', 'global.css');
const admin = read('..', 'src', 'styles.css');

/** The custom properties in the one block that `opening` matches. */
function declarations(css: string, opening: RegExp): Record<string, string> {
  const blocks = [...css.matchAll(new RegExp(`${opening.source}\\s*\\{([^}]*)\\}`, 'g'))];
  expect(blocks.length, `blocks that match ${opening}`).toBe(1);
  return Object.fromEntries([...blocks[0]![1]!.matchAll(/(--[\w*-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()]));
}

const LIGHT = /(?<=^|[;}])\s*:root/;
const DARK = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root/;
const light = declarations(mobile, /(?<=[{;}]\s*):root/);

describe('the colours of the mobile app', () => {
  it('are the same in light', () => {
    expect(Object.keys(light).length).toBeGreaterThan(15);
    expect(declarations(admin, LIGHT)).toEqual(light);
  });
  it('are the same in dark, by the system', () => {
    const dark = declarations(mobile, /\.dark:root/);
    expect(dark).not.toEqual(light);
    expect(declarations(admin, DARK)).toEqual(dark);
  });
});

describe('the Tailwind theme', () => {
  const theme = declarations(admin, /@theme inline/);

  it('has a colour for every token, and no other', () => {
    const colours = Object.entries(theme).filter(([name]) => name.startsWith('--color-'));
    expect(Object.fromEntries(colours)).toEqual({
      '--color-*': 'initial',
      ...Object.fromEntries(Object.keys(light).map((name) => [name.replace('--', '--color-'), `rgb(var(${name}))`])),
    });
  });
  it('has no text under 14 px', () => {
    const sizes = Object.entries(theme).filter(([name]) => /^--text-[a-z0-9]+$/.test(name));
    expect(theme['--text-*']).toBe('initial');
    expect(sizes.length).toBeGreaterThan(2);
    for (const [name, value] of sizes) {
      expect(value, name).toMatch(/^[\d.]+rem$/);
      expect(parseFloat(value) * 16, name).toBeGreaterThanOrEqual(14);
    }
  });
});
