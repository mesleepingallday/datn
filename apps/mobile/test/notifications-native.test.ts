/** Runs the real state/notifications.native.ts. Stand-ins: the phone behind expo-notifications, and its storage. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alert } from '../src/lib/notify';

const phone = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  alarms: new Map<string, { date: Date }>(),
  tray: [] as string[],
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
  scheduleNotificationAsync: async (n: { identifier: string; trigger: { date: Date } }) => void phone.alarms.set(n.identifier, n.trigger),
  cancelScheduledNotificationAsync: async (id: string) => void phone.alarms.delete(id),
  getAllScheduledNotificationsAsync: async () => [...phone.alarms.keys()].map((identifier) => ({ identifier })),
  getPresentedNotificationsAsync: async () => phone.tray.map((identifier) => ({ request: { identifier } })),
}));
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native', () => ({ Alert: {}, Linking: {}, Platform: { OS: 'android', Version: 34 } }));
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
