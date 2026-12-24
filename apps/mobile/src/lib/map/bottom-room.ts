/** How high the list and the cards at the bottom of a phone's map may be. Pure. */

/** Under the chips, while the keyboard is open. */
const CHIPS = 60;
/** What stays free at the top of the map: the line chips, and the credits in two lines under them. */
export const TOP_FREE = 132;
/** The list's field, tabs and sort choice with a row or two. */
const LIST = 320;
/** A card's name and buttons with a line or two to scroll. */
const CARD_MIN = 180;

/** `slot`: the height of what stands over the list or the card (the note, the time). */
type Bottom = { map: number; slot: number };

/** The open list: up to two thirds of the map with the slot, on a short map more, so that some rows show. */
export function listHeight({ map, slot, keyboard }: Bottom & { keyboard: number }): number {
  const usual = Math.max(Math.floor((map * 2) / 3) - slot, Math.min(LIST, map - TOP_FREE - slot));
  return Math.min(usual, map - keyboard - Math.max(slot, CHIPS));
}

/** The card of what is selected; its text scrolls when it is longer. */
export function cardMaxHeight({ map, slot }: Bottom): number {
  return Math.max(CARD_MIN, map - slot - TOP_FREE);
}
