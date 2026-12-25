/** Runs the real state/notifications.native.ts. Stand-ins: the phone behind expo-notifications, and its storage. */
import type { TFunction } from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alertData, type Alert } from '../src/lib/notify';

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
  /** The notification the passenger tapped last. */
  tapped: null as { actionIdentifier: string; notification: object } | null,
  /** Tells the app that a demo scenario starts or ends. */
  newEpoch: () => {},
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
        phone.mayNotify = { granted, status: granted ? 'granted' : 'denied', canAskAgain: true };
        resolve(phone.mayNotify);
      };
    }),
  scheduleNotificationAsync: async (n: { identifier: string; trigger: { date: Date } }) => void phone.alarms.set(n.identifier, n.trigger),
  cancelScheduledNotificationAsync: async (id: string) => void phone.alarms.delete(id),
  getAllScheduledNotificationsAsync: async () => [...phone.alarms.keys()].map((identifier) => ({ identifier })),
  getPresentedNotificationsAsync: async () => phone.tray.map((identifier) => ({ request: { identifier } })),
  dismissNotificationAsync: async (id: string) => void (phone.tray = phone.tray.filter((tag) => tag !== id)),
  dismissAllNotificationsAsync: async () => void (phone.tray = []),
  DEFAULT_ACTION_IDENTIFIER: 'default',
  useLastNotificationResponse: () => phone.tapped,
  clearLastNotificationResponse: () => {},
}));
vi.mock('expo-router', () => ({ router: { push: () => {} } }));
// The one hook in here is called as a plain function, with its effects run at once.
vi.mock('react', () => ({ useEffect: (effect: () => void) => effect(), useRef: (current: unknown) => ({ current }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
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
vi.mock('../src/state/alerts', () => ({ useFollowedAlerts: (_post: unknown, newEpoch: () => void) => void (phone.newEpoch = newEpoch) }));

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
  phone.tapped = null;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the reminder alarms on the phone', () => {
  /** The alarm went off at 09:45 with the app closed; now it is 09:50 and the app is started again. */
  const wentOff = async (mayNotify: typeof phone.mayNotify) => {
    phone.mayNotify = mayNotify;
    vi.setSystemTime(at('09:00'));
    const app = await startApp();
    await app.reminderAlarms.set(reminder('10:30'), at('09:45'), new Date(at('09:45')));
    expect(phone.alarms.get(TAG)?.date).toEqual(new Date(at('09:45')));
    phone.alarms.clear();
    if (mayNotify.granted) phone.tray.push(TAG);
    vi.setSystemTime(at('09:50'));
    return startApp();
  };
  const ALLOWED = { granted: true, status: 'granted', canAskAgain: true };
  const NOT_YET = { granted: false, status: 'denied', canAskAgain: true };

  it.each([
    ['in the tray', true],
    ['gone from it', false],
  ])('are not set again once one went off, also by the app started anew: it is %s', async (_, inTray) => {
    const app = await wentOff(ALLOWED);
    if (!inTray) phone.tray = [];
    expect(await app.reminderAlarms.set(reminder('10:50'), at('10:05'), new Date(at('10:05')))).toBe(inTray);
    expect(phone.alarms.size).toBe(0);
  });

  it('are set again when the app may not notify, so that nobody saw it', async () => {
    const app = await wentOff(NOT_YET);
    expect(await app.reminderAlarms.set(reminder('10:50'), at('10:05'), new Date(at('10:05')))).toBe(false);
    expect(phone.alarms.get(TAG)?.date).toEqual(new Date(at('10:05')));
  });

  describe('when the passenger opened the one that went off, which starts the app', () => {
    const openedIt = async () => {
      const app = await wentOff(ALLOWED);
      phone.tray = [];
      phone.tapped = { actionIdentifier: 'default', notification: { date: at('09:45'), request: { identifier: TAG, content: { data: alertData(reminder('10:30')) } } } };
      app.useSystemNotifications(true);
      return app;
    };

    it('do not come again', async () => {
      const app = await openedIt();
      expect(await app.reminderAlarms.claim(TAG)).toBe('nowhere');
    });

    it('come again once a demo scenario has started or ended', async () => {
      const app = await openedIt();
      phone.newEpoch();
      expect(await app.reminderAlarms.claim(TAG)).not.toBe('nowhere');
    });
  });

  it('are taken out of the tray with the run they are for', async () => {
    const app = await wentOff(ALLOWED);
    phone.tray.push('SE3@2026-12-24|remind');
    await app.reminderAlarms.forget(TAG);
    expect(phone.tray).toEqual(['SE3@2026-12-24|remind']);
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

  it.each([
    ['allowed', { granted: true, status: 'granted', canAskAgain: true }],
    ['refused for good', { granted: false, status: 'denied', canAskAgain: false }],
  ])('is not asked when the phone has their answer: %s', async (_, mayNotify) => {
    phone.mayNotify = mayNotify;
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
