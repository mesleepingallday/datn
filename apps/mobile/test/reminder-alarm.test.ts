import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alertTag, type Alert } from '../src/lib/notify';
import { createReminderAlarms, shownWhileOpen, type Phone } from '../src/lib/reminder-alarm';

const TAG = 'SE1@2026-12-24|remind';
const MIN = 60_000;
const DUE = Date.parse('2026-12-25T09:45:00+07:00');
/** 20 minutes' delay moves the reminder to here. */
const LATER = DUE + 20 * MIN;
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
  const state = { alarms, tray, sets: 0, cancels: 0, broken: false, mayNotify: true, notes: null as string | null };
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
    async dismiss(tag) {
      if (state.broken) throw new Error('refused');
      if (tray.includes(tag)) tray.splice(tray.indexOf(tag), 1);
    },
    async mayNotify() {
      if (state.broken) throw new Error('refused');
      return state.mayNotify;
    },
    async load() {
      return state.notes;
    },
    async save(notes) {
      state.notes = notes;
    },
  };
  /** The alarm goes off. Android drops it unseen when the app may not notify. */
  const ring = () => {
    vi.setSystemTime(alarms.get(TAG)!.date);
    alarms.delete(TAG);
    if (state.mayNotify) tray.push(TAG);
  };
  /** The app is closed and started again. */
  const reopen = (changed: Partial<Phone> = {}) => createReminderAlarms({ ...phone, ...changed });
  return { ...reopen(), reopen, ring, phone: state };
}

/** Lets what the app does in the background finish, such as writing its notes. */
const settled = () => new Promise((r) => setTimeout(r));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(DUE - 60 * MIN);
});
afterEach(() => {
  vi.useRealTimers();
});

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
    await a.set(reminder('SE1 rời Huế lúc 10:50'), LATER, new Date(LATER));
    expect(a.phone.alarms.get(TAG)).toEqual({ title: 'SE1 rời Huế lúc 10:50', date: new Date(LATER) });
    await a.set(reminder('SE1 leaves Huế at 10:50'), LATER, new Date(LATER));
    expect(a.phone.alarms.get(TAG)?.title).toBe('SE1 leaves Huế at 10:50');
    expect(a.phone.alarms.size).toBe(1);
  });

  it('is gone when the passenger unfollows right after following', async () => {
    const a = fakePhone();
    await Promise.all([a.set(reminder(), DUE, new Date(DUE)), a.forget(TAG)]);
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

  it('is set, and cancelled, at the next try when the phone refused', async () => {
    const a = fakePhone();
    a.phone.broken = true;
    await a.set(reminder(), DUE, new Date(DUE));
    a.phone.broken = false;
    await a.set(reminder(), DUE, new Date(DUE));
    expect(a.phone.alarms.size).toBe(1);
    a.phone.broken = true;
    await a.cancel(TAG);
    a.phone.broken = false;
    await a.cancel(TAG);
    expect(a.phone.alarms.size).toBe(0);
  });
});

describe.each(['in the same run of the app', 'after a restart'])('an alarm that went off, %s', (when) => {
  /** The phone reminded at DUE; the passenger then did `what` with it. The train is late now. */
  const rang = async (what: 'left it in the tray' | 'opened it' | 'swiped it away') => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    if (what !== 'left it in the tray') a.phone.tray.pop();
    if (what === 'opened it') a.noteOpened(TAG);
    await settled();
    vi.setSystemTime(DUE + 5 * MIN);
    return { ...(when === 'after a restart' ? a.reopen() : a), phone: a.phone };
  };
  const setLater = (a: Awaited<ReturnType<typeof rang>>) => a.set(reminder('SE1 rời Huế lúc 10:50'), LATER, new Date(LATER));

  it.each(['left it in the tray', 'opened it'] as const)('is not set again, and the passenger has it: they %s', async (what) => {
    const a = await rang(what);
    expect(await setLater(a)).toBe(true);
    expect(a.phone.alarms.size).toBe(0);
  });

  it('is not set again when it is gone, but whether they had it is not certain', async () => {
    const a = await rang('swiped it away');
    expect(await setLater(a)).toBe(false);
    // Nor for a third time, when the train is later still.
    expect(await a.set(reminder('SE1 rời Huế lúc 11:10'), LATER + 20 * MIN, new Date(LATER + 20 * MIN))).toBe(false);
    expect(a.phone.alarms.size).toBe(0);
    vi.setSystemTime(LATER + 20 * MIN);
    expect(await a.claim(TAG)).toBe('banner');
  });

  it('stays noted when it is cancelled, because the train has left or alerts are off', async () => {
    const a = await rang('swiped it away');
    await a.cancel(TAG);
    await setLater(a);
    expect(a.phone.alarms.size).toBe(0);
    vi.setSystemTime(LATER);
    expect(await a.claim(TAG)).toBe('banner');
  });

  describe.each(['left it in the tray', 'opened it', 'swiped it away'] as const)('is forgotten with the run: they %s', (what) => {
    it.each(['at once', 'after the train had left', 'after the app had looked for it'])('and set afresh when they follow it again, unfollowed %s', async (how) => {
      const a = await rang(what);
      if (how === 'after the train had left') await a.cancel(TAG);
      if (how === 'after the app had looked for it') await a.claim(TAG);
      await a.forget(TAG);
      expect(a.phone.tray).toEqual([]);
      expect(await setLater(a)).toBe(false);
      expect(a.phone.alarms.get(TAG)?.date).toEqual(new Date(LATER));
    });

    it('and does not hide a reminder that is due as soon as they follow it again', async () => {
      const a = await rang(what);
      await a.forget(TAG);
      expect(await a.claim(TAG)).toBe('everywhere');
    });
  });
});

describe('an alarm that did not go off', () => {
  it('is set again when the phone lost it before its time', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.phone.alarms.clear();
    const again = a.reopen();
    expect(await again.set(reminder(), DUE, new Date(DUE))).toBe(false);
    expect(a.phone.alarms.size).toBe(1);
  });

  it('moves with the train when Android is late with it', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    vi.setSystemTime(DUE + 5 * MIN);
    expect(await a.reopen().set(reminder('SE1 rời Huế lúc 10:50'), LATER, new Date(LATER))).toBe(false);
    expect(a.phone.alarms.get(TAG)).toEqual({ title: 'SE1 rời Huế lúc 10:50', date: new Date(LATER) });
  });

  it.each([
    ['still waiting', 0],
    ['late', 65 * MIN],
  ])('is not taken for one that did once it was cancelled, also after a restart: %s', async (_, later) => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    vi.setSystemTime(Date.now() + later);
    await a.cancel(TAG);
    expect(a.phone.alarms.size).toBe(0);
    vi.setSystemTime(DUE + 5 * MIN);
    await a.reopen().set(reminder('SE1 rời Huế lúc 10:50'), LATER, new Date(LATER));
    expect(a.phone.alarms.size).toBe(1);
  });

  it('is set again when the app may not notify: Android dropped it, and nobody saw it', async () => {
    const a = fakePhone();
    a.phone.mayNotify = false;
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    expect(await a.set(reminder('SE1 rời Huế lúc 10:50'), LATER, new Date(LATER))).toBe(false);
    expect(a.phone.alarms.get(TAG)?.date).toEqual(new Date(LATER));
  });
});

describe('where the app still has to show a due reminder', () => {
  it('is everywhere while the phone has not shown it: the app takes the alarm back', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    expect(await a.claim(TAG)).toBe('everywhere');
    expect(a.phone.alarms.size).toBe(0);
  });

  it('is the same after a restart, when Android is late with the alarm', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    vi.setSystemTime(DUE + 5 * MIN);
    expect(await a.reopen().claim(TAG)).toBe('everywhere');
    expect(a.phone.alarms.size).toBe(0);
  });

  it('is nowhere when the passenger has it in the tray, or opened it from there', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    const again = a.reopen();
    expect(await again.claim(TAG)).toBe('nowhere');
    a.phone.tray.pop();
    again.noteOpened(TAG);
    expect(await again.claim(TAG)).toBe('nowhere');
  });

  it.each(['in the same run of the app', 'after a restart'])('is only the banner once it went off and is gone: swiped away, or the phone was off (%s)', async (when) => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    a.phone.tray.pop();
    expect(await (when === 'after a restart' ? a.reopen() : a).claim(TAG)).toBe('banner');
  });

  it('is everywhere when nobody saw it, because the app may not notify', async () => {
    const a = fakePhone();
    a.phone.mayNotify = false;
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    expect(await a.claim(TAG)).toBe('everywhere');
  });

  it('is nowhere when the phone shows it at that very moment, with the alarm still in its list', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    vi.setSystemTime(DUE);
    a.phone.tray.push(TAG);
    expect(await a.claim(TAG)).toBe('nowhere');
    expect(a.phone.alarms.size).toBe(0);
  });

  it('is everywhere when the phone never had it: followed late, alerts were off, or lost before its time', async () => {
    vi.setSystemTime(DUE + 5 * MIN);
    const late = fakePhone();
    expect(await late.claim(TAG)).toBe('everywhere');
    expect(await late.reopen().claim(TAG)).toBe('everywhere');

    vi.setSystemTime(DUE - 60 * MIN);
    const off = fakePhone();
    await off.set(reminder(), DUE, new Date(DUE));
    await off.cancel(TAG);
    vi.setSystemTime(DUE + 5 * MIN);
    expect(await off.claim(TAG)).toBe('everywhere');

    // The train caught up, so it is due before the time the alarm was set to.
    vi.setSystemTime(DUE - 60 * MIN);
    const lost = fakePhone();
    await lost.set(reminder(), DUE, new Date(DUE));
    lost.phone.alarms.clear();
    expect(await lost.reopen().claim(TAG)).toBe('everywhere');
  });

  it('is the banner for one that went off and is gone, though an older one was opened', async () => {
    const a = fakePhone();
    a.noteOpened(TAG);
    await a.set(reminder('SE1 rời Đà Nẵng lúc 13:29'), LATER, new Date(LATER));
    a.ring();
    a.phone.tray.pop();
    expect(await a.claim(TAG)).toBe('banner');
  });

  it('is everywhere in a new demo scenario, also after the last one was opened', async () => {
    const a = fakePhone();
    a.noteOpened(TAG);
    a.forgetOpened();
    expect(await a.claim(TAG)).toBe('everywhere');
  });

  it('is not nowhere after a restart either, when what was opened was from before a new demo scenario', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    a.phone.tray.pop();
    a.noteOpened(TAG);
    await settled();
    a.forgetOpened();
    await settled();
    expect(await a.reopen().claim(TAG)).toBe('banner');
  });

  it('is everywhere when the phone does not answer', async () => {
    const a = fakePhone();
    a.phone.broken = true;
    expect(await a.claim(TAG)).toBe('everywhere');
  });

  it('leaves an alarm the phone did not take back to be cancelled later, when alerts are switched off', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.phone.broken = true;
    await a.claim(TAG);
    a.phone.broken = false;
    await a.cancel(TAG);
    expect(a.phone.alarms.size).toBe(0);
  });

  it('lets the same alarm be set again afterwards', async () => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    await a.claim(TAG);
    await a.set(reminder(), DUE, new Date(DUE));
    expect(a.phone.alarms.size).toBe(1);
  });

  it.each(['answered', 'did not answer'])('lets the run be followed again after it went off, when the phone %s', async (how) => {
    const a = fakePhone();
    await a.set(reminder(), DUE, new Date(DUE));
    a.ring();
    a.phone.broken = how === 'did not answer';
    await a.claim(TAG);
    a.phone.broken = false;
    await a.forget(TAG);
    await a.set(reminder('SE1 rời Đà Nẵng lúc 13:29'), LATER, new Date(LATER));
    expect(a.phone.alarms.size).toBe(1);
  });
});

describe('what the app noted about its alarms, when it cannot be read', () => {
  const unreadable: Record<string, Phone['load']> = {
    'the read fails': async () => {
      throw new Error('no storage');
    },
    'the read hangs': () => new Promise(() => {}),
    'it is not JSON': async () => '{"SE1',
    'it is something else': async () => '{"a":1}',
    'its entries are something else': async () => '[1,null,{"tag":7}]',
  };

  it.each(Object.keys(unreadable))('does not cost the passenger the reminder: %s', async (why) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    const a = fakePhone();
    const b = a.reopen({ load: unreadable[why] });
    const set = b.set(reminder(), DUE, new Date(DUE));
    await vi.advanceTimersByTimeAsync(1600);
    expect(await set).toBe(false);
    expect(a.phone.alarms.size).toBe(1);
    expect(await b.claim(TAG)).toBe('everywhere');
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
