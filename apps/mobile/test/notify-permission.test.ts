import { describe, expect, it } from 'vitest';
import { toNotifyPermission } from '../src/lib/notify-permission';

describe('toNotifyPermission', () => {
  it('granted', () => {
    expect(toNotifyPermission({ granted: true, status: 'granted', canAskAgain: true })).toBe('granted');
  });
  // Android 13+ before the first ask: expo reports denied (notifications not enabled yet) but can ask.
  it('never asked on Android 13+ (denied, can ask again) is undetermined', () => {
    expect(toNotifyPermission({ granted: false, status: 'denied', canAskAgain: true })).toBe('undetermined');
  });
  it('undetermined, can ask', () => {
    expect(toNotifyPermission({ granted: false, status: 'undetermined', canAskAgain: true })).toBe('undetermined');
  });
  it('refused for good is denied', () => {
    expect(toNotifyPermission({ granted: false, status: 'denied', canAskAgain: false })).toBe('denied');
  });
});
