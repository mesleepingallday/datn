import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rawTrainsOf } from '../src/to-curated';

const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../../data/raw/giotaugiave/${name}.json`, import.meta.url), 'utf8'));

describe('rawTrainsOf', () => {
  it('gives every train of a direction, as in the captured per-train files', () => {
    const table = read('banggiotau-L');
    const trains = rawTrainsOf(table, 'https://giotaugiave.dsvn.vn/api/banggiotau/L');
    expect(trains.map((t) => t.train)).toEqual(table.macTaus);
    // The same text as the file, so the key order is checked too.
    expect(JSON.stringify(trains.find((t) => t.train === 'SE1'))).toBe(JSON.stringify(read('SE1')));
  });
});
