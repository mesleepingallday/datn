import { addDays, type LocalDate } from '@vr/core';

/** `n` consecutive dates starting with `today`. */
export function dateChoices(today: LocalDate, n = 14): LocalDate[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i));
}

export function searchProblem(from: string | null, to: string | null): 'missing' | 'same' | null {
  if (!from || !to) return 'missing';
  if (from === to) return 'same';
  return null;
}
