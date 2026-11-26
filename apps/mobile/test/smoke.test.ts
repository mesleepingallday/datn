import { vnToday } from '@vr/core';
import { expect, it } from 'vitest';

it('resolves @vr/core through the workspace', () => {
  expect(vnToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
