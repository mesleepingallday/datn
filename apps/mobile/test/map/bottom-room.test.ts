import { describe, expect, it } from 'vitest';
import { cardMaxHeight, listHeight, TOP_FREE } from '../../src/lib/map/bottom-room';

/** The map of a phone 640 and one 844 high, without its bars. */
const SHORT = 506;
const TALL = 710;

describe('listHeight', () => {
  it('leaves a third of a tall map free, what stands over the list included', () => {
    expect(listHeight({ map: TALL, slot: 60, keyboard: 0 })).toBe(473 - 60);
    expect(listHeight({ map: TALL, slot: 100, keyboard: 0 })).toBe(473 - 100);
  });
  it('takes more of a short map, so that some rows show, but not the chips and the credits', () => {
    const height = listHeight({ map: SHORT, slot: 100, keyboard: 0 });
    expect(height).toBeGreaterThan(337 - 100);
    expect(height + 100).toBe(SHORT - TOP_FREE);
  });
  it('stays over the keyboard and under the chips', () => {
    expect(listHeight({ map: TALL, slot: 60, keyboard: 300 })).toBe(TALL - 300 - 60);
  });
});

describe('cardMaxHeight', () => {
  it('leaves the chips and the credits free', () => {
    expect(cardMaxHeight({ map: SHORT, slot: 140 })).toBe(SHORT - 140 - TOP_FREE);
  });
  it('is never too low for the name of the train and its buttons', () => {
    expect(cardMaxHeight({ map: 320, slot: 140 })).toBe(180);
  });
});
