import { describe, expect, it } from 'vitest';
import { FAB_GAP, fabBottom, fabVisibleFor } from '../src/lib/chat-fab';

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
