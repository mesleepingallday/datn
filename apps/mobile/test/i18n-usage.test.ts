import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { vi } from '../src/lib/i18n/vi';

const ROOT = join(__dirname, '..');
// Literal t('a.b.c') / t("a.b.c") calls, including i18n.t(...) and this.t(...).
const CALL = /(?<![\w$])t\(\s*(['"])([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)\1/g;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === 'node_modules' || name.startsWith('.')) return [];
    if (statSync(p).isDirectory()) return walk(p);
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [p] : [];
  });
}

function exists(key: string): boolean {
  let node: unknown = vi;
  const parts = key.split('.');
  for (const [i, part] of parts.entries()) {
    if (typeof node !== 'object' || node === null) return false;
    const rec = node as Record<string, unknown>;
    if (part in rec) {
      node = rec[part];
    } else if (i === parts.length - 1 && (`${part}_one` in rec || `${part}_other` in rec)) {
      return true;
    } else return false;
  }
  return typeof node === 'string';
}

describe('i18n usage', () => {
  it('every literal t() key exists in vi', () => {
    const missing: string[] = [];
    for (const file of [...walk(join(ROOT, 'app')), ...walk(join(ROOT, 'src'))]) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(CALL)) {
        if (!exists(m[2]!)) missing.push(`${relative(ROOT, file)}: ${m[2]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
