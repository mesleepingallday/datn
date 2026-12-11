import type { LocalDate } from '@vr/core';

/** Which end of the trip a station fills. */
export type Side = 'from' | 'to';

/**
 * The search the user is putting together on Home. The station picker and the station screen's
 * "Depart from here" / "Arrive here" write into it.
 */
export type SearchDraft = {
  from: string | null;
  to: string | null;
  /** The chosen travel date; null means today (see `effectiveDate`). */
  date: LocalDate | null;
};

export type DraftAction =
  | { type: 'setStation'; side: Side; code: string }
  | { type: 'swap' }
  | { type: 'setDate'; date: LocalDate }
  | { type: 'applyRoute'; from: string; to: string };

export const initialDraft: SearchDraft = { from: null, to: null, date: null };

const other = (side: Side): Side => (side === 'from' ? 'to' : 'from');

export function draftReducer(state: SearchDraft, action: DraftAction): SearchDraft {
  switch (action.type) {
    case 'setStation': {
      const { side, code } = action;
      if (state[side] === code) return state;
      // Choosing the station already on the other side swaps the two, so a trip never has one
      // station at both ends (with nothing on this side yet, the other side is just cleared).
      const otherSide = other(side);
      const otherCode = state[otherSide] === code ? state[side] : state[otherSide];
      return { ...state, [side]: code, [otherSide]: otherCode };
    }
    case 'swap':
      return { ...state, from: state.to, to: state.from };
    case 'setDate':
      return { ...state, date: action.date };
    case 'applyRoute':
      return { ...state, from: action.from, to: action.to };
  }
}

/** The date to search: the chosen one, or today when none is chosen or it has passed. */
export function effectiveDate(draft: SearchDraft, today: LocalDate): LocalDate {
  // YYYY-MM-DD strings compare in date order.
  return draft.date !== null && draft.date >= today ? draft.date : today;
}

/** Reads a `side` route param. */
export function parseSide(value: string | string[] | undefined): Side | null {
  return value === 'from' || value === 'to' ? value : null;
}
