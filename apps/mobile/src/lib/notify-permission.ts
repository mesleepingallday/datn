export type NotifyPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** The parts of expo-notifications' permission status we read. */
export type PermissionStatusLike = { granted: boolean; status: string; canAskAgain: boolean };

/**
 * On Android 13+ (`runtimePrompt`) expo reports `denied` before the first ask (notifications are
 * not enabled yet) with `canAskAgain: true`, so that counts as undetermined. Without a runtime
 * prompt (Android 12 and below) `denied` means notifications are off in system settings.
 */
export function toNotifyPermission(p: PermissionStatusLike, opts: { runtimePrompt: boolean }): NotifyPermission {
  if (p.granted) return 'granted';
  if (!p.canAskAgain) return 'denied';
  return p.status === 'undetermined' || opts.runtimePrompt ? 'undetermined' : 'denied';
}
