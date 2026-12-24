/** Runs the real state/notifications.native.ts. Stand-ins: the phone behind expo-notifications, and its storage. */
import type { TFunction } from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alert } from '../src/lib/notify';

type Button = { text: string; onPress?: () => void };
const phone = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  alarms: new Map<string, { date: Date }>(),
  tray: [] as string[],
  mayNotify: { granted: false, status: 'denied', canAskAgain: true },
  /** The app's own dialog, while it is on screen. */
  dialog: null as { buttons: Button[]; onDismiss?: () => void } | null,
  /** Answers the phone's dialog, while that is on screen. */
  answer: null as ((granted: boolean) => void) | null,
  app: { currentState: 'active' },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => phone.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void phone.storage.set(key, value),
  },
}));
vi.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 6 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => {},
  getPermissionsAsync: async () => phone.mayNotify,
  requestPermissionsAsync: () =>
    new Promise((resolve) => {
      phone.answer = (granted) => {
        phone.answer = null;
        phone.mayNotify = { granted, status: granted ? 'granted' : 'denied', canAskAgain: false };
        resolve(phone.mayNotify);
      };
    }),
  scheduleNotificationAsync: async (n: { identifier: string; trigger: { date: Date } }) => void phone.alarms.set(n.identifier, n.trigger),
  cancelScheduledNotificationAsync: async (id: string) => void phone.alarms.delete(id),
  getAllScheduledNotificationsAsync: async () => [...phone.alarms.keys()].map((identifier) => ({ identifier })),
  getPresentedNotificationsAsync: async () => phone.tray.map((identifier) => ({ request: { identifier } })),
}));
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native', () => ({
  Alert: {
    // As on Android: a dialog asked for while the app is not on screen never comes, and nothing says so.
    // A new one closes the one before.
    alert: (_title: string, _body: string, buttons: Button[], options?: { onDismiss?: () => void }) => {
      if (phone.app.currentState !== 'active') return;
      phone.dialog?.onDismiss?.();
      phone.dialog = { buttons, onDismiss: options?.onDismiss };
    },
  },
  AppState: phone.app,
  Linking: {},
  Platform: { OS: 'android', Version: 34 },
}));
vi.mock('../src/state/alerts', () => ({ useFollowedAlerts: () => {} }));

/** The app is started, or closed and started again. */
const startApp = () => {
  vi.resetModules();
  return import('../src/state/notifications.native');
};

const TAG = 'SE1@2026-12-24|remind';
const at = (hhmm: string) => Date.parse(`2026-12-25T${hhmm}:00+07:00`);
const reminder = (time: string): Alert => ({
  id: TAG,
  runKey: 'SE1@2026-12-24',
  title: `SE1 rời Huế lúc ${time}`,
  body: 'Nếu đi, hãy chuẩn bị hành lý và ra ga.',
  trainCode: 'SE1',
  serviceDate: '2026-12-24',
  reminder: true,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  phone.storage.clear();
  phone.alarms.clear();
  phone.tray = [];
  phone.mayNotify = { granted: false, status: 'denied', canAskAgain: true };
  phone.dialog = null;
  phone.answer = null;
  phone.app.currentState = 'active';
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the reminder alarms on the phone', () => {
  it.each([
    ['in the tray', true],
    ['gone from it', false],
  ])('are not set again once one went off, also by the app started anew: it is %s', async (_, inTray) => {
    vi.setSystemTime(at('09:00'));
    const app = await startApp();
    await app.reminderAlarms.set(reminder('10:30'), at('09:45'), new Date(at('09:45')));
    expect(phone.alarms.get(TAG)?.date).toEqual(new Date(at('09:45')));

    phone.alarms.clear();
    if (inTray) phone.tray.push(TAG);
    vi.setSystemTime(at('09:50'));
    const again = await startApp();
    expect(await again.reminderAlarms.set(reminder('10:50'), at('10:05'), new Date(at('10:05')))).toBe(inTray);
    expect(phone.alarms.size).toBe(0);
  });
});

describe('the question whether the app may notify', () => {
  const t = ((key: string) => key) as unknown as TFunction;
  /** Lets the app hear what the phone said. */
  const settled = () => new Promise((r) => setTimeout(r));
  const tap = (text: string) => phone.dialog!.buttons.find((b) => b.text === text)!.onPress?.();
  /** The passenger follows their first run; then the app's dialog is up. */
  const follow = async () => {
    const app = await startApp();
    void app.askOnFirstFollow(t);
    const over = vi.fn();
    void app.openQuestion()?.then(over);
    await settled();
    return { app, over };
  };

  it('is open from the moment they follow, before the dialog is up', async () => {
    const app = await startApp();
    expect(app.openQuestion()).toBeNull();
    void app.askOnFirstFollow(t);
    expect(phone.dialog).toBeNull();
    expect(app.openQuestion()).not.toBeNull();
  });

  it('is over when they choose "Để sau"', async () => {
    const { app, over } = await follow();
    expect(over).not.toHaveBeenCalled();
    tap('notify.permissionLater');
    await settled();
    expect(over).toHaveBeenCalledOnce();
    expect(app.openQuestion()).toBeNull();
  });

  it.each([true, false])('goes on in the phone\'s own dialog after "Cho phép", and is over when they answer that (allowed: %s)', async (granted) => {
    const { app, over } = await follow();
    tap('notify.permissionAllow');
    await settled();
    expect(phone.answer).not.toBeNull();
    expect(over).not.toHaveBeenCalled();
    expect(app.openQuestion()).not.toBeNull();
    phone.answer!(granted);
    await settled();
    expect(over).toHaveBeenCalledOnce();
    expect(app.openQuestion()).toBeNull();
  });

  it('is over when the dialog goes away without an answer', async () => {
    const { app, over } = await follow();
    phone.dialog!.onDismiss?.();
    await settled();
    expect(over).toHaveBeenCalledOnce();
    expect(app.openQuestion()).toBeNull();
  });

  it('goes on when following again quickly brings a second dialog in place of the first', async () => {
    const { app } = await follow();
    void app.askOnFirstFollow(t);
    await settled();
    expect(app.openQuestion()).not.toBeNull();
    tap('notify.permissionLater');
    await settled();
    expect(app.openQuestion()).toBeNull();
  });

  it('is over when the app has left the screen before the dialog could come', async () => {
    const app = await startApp();
    void app.askOnFirstFollow(t);
    phone.app.currentState = 'background';
    await settled();
    expect(phone.dialog).toBeNull();
    expect(app.openQuestion()).toBeNull();
  });

  it.each([true, false])('is not asked again once the phone has their answer (allowed: %s)', async (granted) => {
    phone.mayNotify = { granted, status: granted ? 'granted' : 'denied', canAskAgain: false };
    const { app } = await follow();
    expect(phone.dialog).toBeNull();
    expect(app.openQuestion()).toBeNull();
  });

  it('is also open while the phone asks because they switched the alerts on in Settings', async () => {
    const app = await startApp();
    const permission = app.requestNotifyPermission(t);
    expect(app.openQuestion()).not.toBeNull();
    await settled();
    phone.answer!(true);
    expect(await permission).toBe('granted');
    expect(app.openQuestion()).toBeNull();
  });
});
