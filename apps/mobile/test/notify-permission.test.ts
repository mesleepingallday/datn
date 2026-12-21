import { describe, expect, it } from 'vitest';
import { toNotifyPermission } from '../src/lib/notify-permission';

const s = (granted: boolean, status: string, canAskAgain: boolean) => ({ granted, status, canAskAgain });

describe('toNotifyPermission', () => {
  it('granted', () => {
    expect(toNotifyPermission(s(true, 'granted', true), { runtimePrompt: true })).toBe('granted');
  });
  // Android 13+ before the first ask: expo reports denied (notifications not enabled yet) but can ask.
  it('Android 13+: denied but can ask again is undetermined', () => {
    expect(toNotifyPermission(s(false, 'denied', true), { runtimePrompt: true })).toBe('undetermined');
  });
  // Android 12 and below: no runtime prompt; denied means notifications are off in system settings.
  it('no runtime prompt: denied with canAskAgain is still denied', () => {
    expect(toNotifyPermission(s(false, 'denied', true), { runtimePrompt: false })).toBe('denied');
  });
  it('undetermined, can ask', () => {
    expect(toNotifyPermission(s(false, 'undetermined', true), { runtimePrompt: false })).toBe('undetermined');
  });
  it('refused for good is denied', () => {
    expect(toNotifyPermission(s(false, 'denied', false), { runtimePrompt: true })).toBe('denied');
  });
});
