import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge taught this app's config (tailwind.config.cjs):
 * - `font-medium` … `font-extrabold` pick a Be Vietnam Pro FAMILY (weights are pinned to 400), so
 *   they conflict with `font-sans`. Without this, `cn('font-sans', 'font-medium')` kept both and
 *   the regular family could win on web.
 * - `rounded-card`, `rounded-control` and `rounded-sheet` are radii, so they replace `rounded-*`.
 */
const twMerge = extendTailwindMerge({
  override: {
    classGroups: {
      'font-weight': [{ font: ['thin', 'extralight', 'light', 'normal', 'black'] }],
    },
  },
  extend: {
    classGroups: {
      'font-family': [{ font: ['sans', 'medium', 'semibold', 'bold', 'extrabold'] }],
      rounded: [{ rounded: ['card', 'control', 'sheet'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
