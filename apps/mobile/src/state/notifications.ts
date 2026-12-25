/**
 * Web (and the default for typecheck): no system notifications. The native build resolves
 * `notifications.native.ts`, which has the same exports. The in-app LiveBanner works on both.
 */
import type { TFunction } from 'i18next';
import type { ReminderAlarms } from '../lib/reminder-alarm';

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

/** While the passenger is asked whether the app may notify: never on the web. */
export function openQuestion(): Promise<unknown> | null {
  return null;
}

export function openNotificationSettings(): void {}

/** No alarms on the web: an open page reminds by itself. */
export const reminderAlarms: Pick<ReminderAlarms, 'set' | 'cancel' | 'forget' | 'claim'> = {
  set: async () => false,
  cancel: async () => {},
  forget: async () => {},
  claim: async () => 'everywhere',
};

/** Mount once inside the root stack: posts alerts, clears them on epoch change, opens tapped runs. */
export function useSystemNotifications(_inApp: boolean): void {}
