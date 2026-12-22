/**
 * Web (and the default for typecheck): no system notifications. The native build resolves
 * `notifications.native.ts`, which has the same exports. The in-app LiveBanner works on both.
 */
import type { TFunction } from 'i18next';

export type NotifyPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** Whether this platform can show system notifications at all. */
export const SYSTEM_NOTIFICATIONS = false;

export async function getNotifyPermission(): Promise<NotifyPermission> {
  return 'unsupported';
}

/** Creates the Android channel, then asks the OS. */
export async function requestNotifyPermission(_t: TFunction): Promise<NotifyPermission> {
  return 'unsupported';
}

/** On the first follow: explains, then asks, if the OS has not been asked yet. */
export async function askOnFirstFollow(_t: TFunction): Promise<void> {}

export function openNotificationSettings(): void {}

/** Mount once inside the root stack: posts alerts, clears them on epoch change, opens tapped runs. */
export function useSystemNotifications(_inApp: boolean): void {}
