import type { TFunction } from 'i18next';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert as RNAlert, Linking, Platform } from 'react-native';
import { alertData, alertFromData, alertHref } from '../lib/notify';
import { useFollowedAlerts } from './alerts';

import { toNotifyPermission, type NotifyPermission } from '../lib/notify-permission';

export type { NotifyPermission };

export const SYSTEM_NOTIFICATIONS = true;

/** The one Android channel for run alerts. */
const CHANNEL_ID = 'train-updates';

/** iOS always prompts; Android only from 13 (API 33). */
const RUNTIME_PROMPT = Platform.OS !== 'android' || Number(Platform.Version) >= 33;

// In the foreground the in-app LiveBanner shows the alert; the system one only goes to the tray.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function getNotifyPermission(): Promise<NotifyPermission> {
  try {
    return toNotifyPermission(await Notifications.getPermissionsAsync(), { runtimePrompt: RUNTIME_PROMPT });
  } catch {
    return 'unsupported';
  }
}

async function ensureChannel(t: TFunction): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: t('notify.channel'),
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Creates the Android channel first (Android 13+ needs one before it will prompt), then asks. */
export async function requestNotifyPermission(t: TFunction): Promise<NotifyPermission> {
  try {
    await ensureChannel(t);
    return toNotifyPermission(await Notifications.requestPermissionsAsync(), { runtimePrompt: RUNTIME_PROMPT });
  } catch {
    return 'unsupported';
  }
}

/** On the first follow: explains, then asks, if the OS has not been asked yet. */
export async function askOnFirstFollow(t: TFunction): Promise<void> {
  if ((await getNotifyPermission()) !== 'undetermined') return;
  RNAlert.alert(t('notify.permissionTitle'), t('notify.permissionBody'), [
    { text: t('notify.permissionLater'), style: 'cancel' },
    { text: t('notify.permissionAllow'), onPress: () => void requestNotifyPermission(t) },
  ]);
}

export function openNotificationSettings(): void {
  Linking.openSettings().catch(() => {});
}

/** Mount once inside the root stack: posts alerts, clears them on epoch change, opens tapped runs. */
/** `inApp`: onboarded and signed in; a tapped run waits for it so the sign-in guard cannot drop it. */
export function useSystemNotifications(inApp: boolean): void {
  const shown = useRef(new Set<string>());

  useFollowedAlerts(
    (alert) => {
      // One notification per run: the run key as identifier replaces the previous one in place.
      Notifications.scheduleNotificationAsync({
        identifier: alert.runKey,
        content: { title: alert.title, body: alert.body, data: alertData(alert) },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      })
        .then(() => shown.current.add(alert.runKey))
        .catch(() => {});
    },
    () => {
      for (const id of shown.current) Notifications.dismissNotificationAsync(id).catch(() => {});
      shown.current.clear();
    },
  );

  // A tap (also the one that cold-started the app) opens the run, once onboarded and signed in.
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!response || !inApp) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const req = response.notification.request;
    const key = `${req.identifier}|${response.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;
    const target = alertFromData(req.content.data);
    if (!target) return;
    router.push(alertHref(target));
    Notifications.clearLastNotificationResponse();
  }, [response, inApp]);
}
