export type NotifyPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** The parts of expo-notifications' permission status we read. */
export type PermissionStatusLike = { granted: boolean; status: string; canAskAgain: boolean };

/**
 * Anything the OS still lets us ask about counts as undetermined. On Android 13+ expo reports
 * `denied` before the first ask (notifications are not enabled yet) with `canAskAgain: true`.
 */
export function toNotifyPermission(p: PermissionStatusLike): NotifyPermission {
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}
