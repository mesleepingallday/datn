import { describe, expect, it } from 'vitest';
import { alertTag, type Alert } from '../src/lib/notify';
import { createReminderAlarms, shownWhileOpen, type Phone } from '../src/lib/reminder-alarm';

const TAG = 'SE1@2026-12-24|remind';
const DUE = Date.parse('2026-12-25T09:45:00+07:00');
const reminder = (title = 'SE1 rời Huế lúc 10:30'): Alert => ({
  id: TAG,
  runKey: 'SE1@2026-12-24',
  title,
  body: 'Nếu đi, hãy chuẩn bị hành lý và ra ga.',
  trainCode: 'SE1',
  serviceDate: '2026-12-24',
  reminder: true,
});

/** A phone in memory. Setting an alarm takes a moment, as on a real one. */
function fakePhone() {
  const alarms = new Map<string, { title: string; date: Date }>();
  const tray: string[] = [];
  const state = { alarms, tray, sets: 0, cancels: 0, broken: false };
  const phone: Phone = {
    async set(alert, date) {
      state.sets++;
      await new Promise((r) => setTimeout(r, 5));
      if (state.broken) throw new Error('refused');
      alarms.set(alertTag(alert), { title: alert.title, date });
    },
    async cancel(tag) {
      state.cancels++;
      if (state.broken) throw new Error('refused');
      alarms.delete(tag);
    },
    async pending() {
      if (state.broken) throw new Error('refused');
      return [...alarms.keys()];
    },
    async inTray() {
      if (state.broken) throw new Error('refused');
      return tray;
    },
  };
  /** The alarm goes off. */
  const ring = () => {
    alarms.delete(TAG);
    tray.push(TAG);
  };
  /** The app is closed and started again. */
  const reopen = () => createReminderAlarms(phone);
  return { ...reopen(), reopen, ring, phone: state };
}

describe('the reminder alarm', () => {
  it('is handed to the phone once, however often the app looks', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    // The phone's time for the same moment drifts a little with every clock reading.
    await a.set(reminder(), DUE, new Date(DUE + 400));
    expect(a.phone.alarms.get(TAG)?.date).toEqual(new Date(DUE));
    expect(a.phone.sets).toBe(1);
  });

  it('moves when the train is expected at another time, and changes with the words', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    await a.set(reminder('SE1 rời Huế lúc 10:50'), DUE + 1_200_000, new Date(DUE + 1_200_000));
    expect(a.phone.alarms.get(TAG)).toEqual({ title: 'SE1 rời Huế lúc 10:50', date: new Date(DUE + 1_200_000) });
    await a.set(reminder('SE1 leaves Huế at 10:50'), DUE + 1_200_000, new Date(DUE + 1_200_000));
    expect(a.phone.alarms.get(TAG)?.title).toBe('SE1 leaves Huế at 10:50');
    expect(a.phone.alarms.size).toBe(1);
  });

  it('is gone when the passenger unfollows right after following', async () => {
    const a = fakePhone();
    await Promise.all([a.set(reminder(), DUE, new Date(DUE)), a.cancel(TAG)]);
    expect(a.phone.alarms.size).toBe(0);
  });

  it('can be cancelled when an earlier run of the app set it, and set again', async () => {
    const a = fakePhone();
    a.phone.alarms.set(TAG, { title: 'old', date: new Date(DUE) });
    await a.cancel(TAG);
    expect(a.phone.alarms.size).toBe(0);
    await a.cancel(TAG);
    expect(a.phone.cancels).toBe(1);
    await a.set(reminder(), DUE, new Date(DUE));
    expect(a.phone.alarms.size).toBe(1);
  });

  it('is tried again after the phone refused it', async () => {
    const a = fakePhone();
    a.phone.broken = true;
    await a.set(reminder(), DUE, new Date(DUE));
    a.phone.broken = false;
    await a.set(reminder(), DUE, new Date(DUE));
    expect(a.phone.alarms.size).toBe(1);
  });
});

describe('where the app still has to show a due reminder', () => {
  const now = () => Date.now();
  const yesterday = () => Date.now() - 86_400_000;

  it('is everywhere while the phone has not shown it: the app takes the alarm back', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    expect(await a.claim(TAG, now())).toBe('everywhere');
    expect(a.phone.alarms.size).toBe(0);
  });

  it('is the same after a restart, when Android is late with the alarm', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    expect(await a.reopen().claim(TAG, yesterday())).toBe('everywhere');
    expect(a.phone.alarms.size).toBe(0);
  });

  it('is nowhere when the passenger has it in the tray, or opened it from there', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    const again = a.reopen();
    expect(await again.claim(TAG, yesterday())).toBe('nowhere');
    a.phone.tray.pop();
    again.noteOpened(TAG);
    expect(await again.claim(TAG, yesterday())).toBe('nowhere');
  });

  it('is only the banner once it went off and is gone: swiped away, or the phone was off', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    a.phone.tray.pop();
    expect(await a.claim(TAG, now())).toBe('banner');
    expect(await a.reopen().claim(TAG, yesterday())).toBe('banner');
  });

  it('is everywhere when the phone never had it: followed late, or alerts were off', async () => {
    const late = fakePhone();
    expect(await late.claim(TAG, now())).toBe('everywhere');
    const off = fakePhone();
    await off.set(reminder(), DUE, new Date(DUE));
    await off.cancel(TAG);
    expect(await off.claim(TAG, yesterday())).toBe('everywhere');
  });

  it('is everywhere in a new demo scenario, also after the last one was opened', async () => {
    const a = fakePhone();
    a.noteOpened(TAG);
    a.forgetOpened();
    expect(await a.claim(TAG, now())).toBe('everywhere');
  });

  it('is everywhere when the phone does not answer', async () => {
    const a = fakePhone();
    a.phone.broken = true;
    expect(await a.claim(TAG, now())).toBe('everywhere');
  });

  it('lets the same alarm be set again afterwards', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    await a.claim(TAG, now());
    await a.set(reminder(), DUE, new Date(DUE));
    expect(a.phone.alarms.size).toBe(1);
  });
});

describe('a notification that comes while the app is open', () => {
  it('only goes to the tray when the app posted it: the banner shows it', () => {
    const quiet = { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false };
    expect(shownWhileOpen({ channelId: 'train-updates' })).toEqual(quiet);
    expect(shownWhileOpen(null)).toEqual(quiet);
  });

  it('is shown and heard when it is an alarm: the app has not reminded, for example when started without a connection', () => {
    const loud = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
    expect(shownWhileOpen({ type: 'date', repeats: false, value: 1, channelId: 'train-updates' })).toEqual(loud);
  });
});
