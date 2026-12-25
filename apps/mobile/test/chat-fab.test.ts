import { describe, expect, it } from 'vitest';
import { chatWindowFrame, FAB_GAP, fabBottom, fabVisibleFor } from '../src/lib/chat-fab';

describe('fabVisibleFor', () => {
  it('is hidden on Home and on the Assistant tab, where the chat is already at hand', () => {
    expect(fabVisibleFor('/')).toBe(false);
    expect(fabVisibleFor('/assistant')).toBe(false);
  });

  it('is hidden on every onboarding step and on the station picker', () => {
    expect(fabVisibleFor('/onboarding')).toBe(false);
    expect(fabVisibleFor('/onboarding/meet')).toBe(false);
    expect(fabVisibleFor('/pick-station')).toBe(false);
  });

  it('is hidden on every sign-in route', () => {
    for (const path of ['/auth', '/auth/', '/auth/email', '/auth/verify', '/auth/privacy']) {
      expect(fabVisibleFor(path), path).toBe(false);
    }
    expect(fabVisibleFor('/authors')).toBe(true);
  });

  it('is shown everywhere else, including tabs added later', () => {
    for (const path of [
      '/map',
      '/results',
      '/train/SE1',
      '/station/HNO',
      '/settings',
      '/settings/server',
      '/track',
      '/onboardingx',
      '/assistants',
    ]) {
      expect(fabVisibleFor(path), path).toBe(true);
    }
  });

  it('ignores a trailing slash', () => {
    expect(fabVisibleFor('/assistant/')).toBe(false);
    expect(fabVisibleFor('/onboarding/')).toBe(false);
    expect(fabVisibleFor('/map/')).toBe(true);
  });
});

describe('fabBottom', () => {
  it('sits above the tab bar on a tab route (the bar height already includes the bottom inset)', () => {
    expect(fabBottom({ onTabRoute: true, tabBarHeight: 49 + 24, insetBottom: 24 })).toBe(49 + 24 + FAB_GAP);
  });

  it('sits above the safe area on a stack screen, whatever the tab bar measured', () => {
    expect(fabBottom({ onTabRoute: false, tabBarHeight: 73, insetBottom: 24 })).toBe(24 + FAB_GAP);
  });

  it('falls back to the safe area when the tab bar is not at the bottom (height 0)', () => {
    expect(fabBottom({ onTabRoute: true, tabBarHeight: 0, insetBottom: 24 })).toBe(24 + FAB_GAP);
  });
});

describe('chatWindowFrame', () => {
  const base = { windowWidth: 1280, windowHeight: 800, bottom: 100, topInset: 0, right: 20 };
  it('is 400 wide and at most 640 tall, bottom-right, on expanded windows', () => {
    expect(chatWindowFrame({ ...base, expanded: true })).toEqual({ right: 20, width: 400, height: 640 });
    expect(chatWindowFrame({ ...base, windowHeight: 600, expanded: true }).height).toBe(600 - 100 - 12);
  });
  it('spans the width on phones, at most 75% of the height', () => {
    expect(chatWindowFrame({ ...base, windowWidth: 390, windowHeight: 844, expanded: false })).toEqual({
      left: 12,
      right: 12,
      height: 844 * 0.75,
    });
    expect(chatWindowFrame({ ...base, windowWidth: 390, windowHeight: 400, topInset: 30, expanded: false }).height).toBe(258);
  });
  it('never goes negative', () => {
    expect(chatWindowFrame({ ...base, windowHeight: 50, expanded: true }).height).toBe(0);
  });
});
