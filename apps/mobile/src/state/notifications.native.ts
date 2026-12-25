import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TFunction } from 'i18next';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert as RNAlert, AppState, Linking, Platform } from 'react-native';
import { alertData, alertFromData, alertHref, alertTag, type Alert } from '../lib/notify';
import { REMIND_BEFORE_MIN } from '../lib/reminder';
import { createReminderAlarms, shownWhileOpen } from '../lib/reminder-alarm';
import { useFollowedAlerts } from './alerts';

import { toNotifyPermission, type NotifyPermission } from '../lib/notify-permission';

export type { NotifyPermission };

export const SYSTEM_NOTIFICATIONS = true;

/** The one Android channel for run alerts. */
const CHANNEL_ID = 'train-updates';

/** Where the app keeps when its alarms go off. */
const ALARMS_KEY = 'vr.alarms';

/** iOS always prompts; Android only from 13 (API 33). */
const RUNTIME_PROMPT = Platform.OS !== 'android' || Number(Platform.Version) >= 33;

Notifications.setNotificationHandler({
  handleNotification: async ({ request }) => shownWhileOpen(request.trigger),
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

let question: Promise<unknown> | null = null;

/** While the passenger is asked whether the app may notify, by the app or the phone: settles once that is over. */
export function openQuestion(): Promise<unknown> | null {
  return question;
}

function whileOpen<T>(asking: Promise<T>): Promise<T> {
  const done = asking.finally(() => {
    if (question === done) question = null;
  });
  question = done;
  return done;
}

/** Creates the Android channel first (Android 13+ needs one before it will prompt), then asks. */
async function ask(t: TFunction): Promise<NotifyPermission> {
  try {
    await ensureChannel(t);
    return toNotifyPermission(await Notifications.requestPermissionsAsync(), { runtimePrompt: RUNTIME_PROMPT });
  } catch {
    return 'unsupported';
  }
}

async function explainAndAsk(t: TFunction): Promise<void> {
  if ((await getNotifyPermission()) !== 'undetermined') return;
  // React Native drops a dialog for an app that is not on screen without a word: the question would stay open.
  if (AppState.currentState !== 'active') return;
  await new Promise<void>((done) => {
    RNAlert.alert(
      t('notify.permissionTitle'),
      t('notify.permissionBody', { min: REMIND_BEFORE_MIN }),
      [
        { text: t('notify.permissionLater'), style: 'cancel', onPress: () => done() },
        { text: t('notify.permissionAllow'), onPress: () => void ask(t).then(() => done()) },
      ],
      { onDismiss: () => done() },
    );
  });
}

export function requestNotifyPermission(t: TFunction): Promise<NotifyPermission> {
  return whileOpen(ask(t));
}

/** On the first follow: explains, then asks, if the OS has not been asked yet. */
export function askOnFirstFollow(t: TFunction): Promise<void> {
  return whileOpen(explainAndAsk(t));
}

export function openNotificationSettings(): void {
  Linking.openSettings().catch(() => {});
}

const contentOf = (alert: Alert) => ({ title: alert.title, body: alert.body, data: alertData(alert) });

/**
 * The boarding reminders this phone holds. Android 12+ may be up to an hour late with them, unless
 * the app may set exact alarms (the permissions in app.config.ts).
 */
export const reminderAlarms = createReminderAlarms({
  set: (alert, date) =>
    Notifications.scheduleNotificationAsync({
      identifier: alertTag(alert),
      content: contentOf(alert),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID },
    }),
  cancel: (tag) => Notifications.cancelScheduledNotificationAsync(tag),
  pending: async () => (await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier),
  inTray: async () => (await Notifications.getPresentedNotificationsAsync()).map((n) => n.request.identifier),
  dismiss: (tag) => Notifications.dismissNotificationAsync(tag),
  mayNotify: async () => (await getNotifyPermission()) === 'granted',
  load: () => AsyncStorage.getItem(ALARMS_KEY),
  save: (notes) => AsyncStorage.setItem(ALARMS_KEY, notes),
});

/** Mount once inside the root stack: posts alerts, clears them on epoch change, opens tapped runs. */
/** `inApp`: onboarded and signed in; a tapped run waits for it so the sign-in guard cannot drop it. */
export function useSystemNotifications(inApp: boolean): void {
  const { t } = useTranslation();
  // An alarm goes off with the app closed, so its channel has to be there beforehand.
  useEffect(() => void ensureChannel(t).catch(() => {}), [t]);

  useFollowedAlerts(
    (alert) => {
      if (alert.bannerOnly) return;
      // One notice and one reminder per run: the tag as identifier replaces the previous one in place.
      Notifications.scheduleNotificationAsync({
        identifier: alertTag(alert),
        content: contentOf(alert),
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      }).catch(() => {});
    },
    // Every notification this app posts is a run alert, including ones from before a restart.
    () => {
      reminderAlarms.forgetOpened();
      Notifications.dismissAllNotificationsAsync().catch(() => {});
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
    reminderAlarms.noteOpened(req.identifier);
    const target = alertFromData(req.content.data);
    if (!target) return;
    router.push(alertHref(target));
    Notifications.clearLastNotificationResponse();
  }, [response, inApp]);
}
