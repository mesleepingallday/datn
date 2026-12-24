import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');

function screens(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return screens(p);
    return name.endsWith('.tsx') ? [p] : [];
  });
}

/** The props of each `<Animated.…>` tag, without what is inside their braces. */
function animatedTags(src: string): string[] {
  return [...src.matchAll(/<Animated\.\w+/g)].map((m) => {
    let depth = 0;
    let own = '';
    for (let i = m.index; i < src.length; i++) {
      const c = src[i]!;
      if (c === '}') depth--;
      if (depth === 0) own += c;
      if (c === '{') depth++;
      if (c === '>' && depth === 0) break;
    }
    return own;
  });
}

describe('animated views', () => {
  it('are styled with `style`: a className does not reach them', () => {
    const wrong: string[] = [];
    for (const file of [...screens(join(ROOT, 'app')), ...screens(join(ROOT, 'src'))]) {
      for (const tag of animatedTags(readFileSync(file, 'utf8'))) {
        if (/\bclassName=/.test(tag)) wrong.push(`${relative(ROOT, file)}: ${tag.split('\n')[0]}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
