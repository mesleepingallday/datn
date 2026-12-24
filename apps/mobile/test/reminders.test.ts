/**
 * Runs the real state/reminders.tsx in React, with the real alarms and server clock. Stand-ins: the contexts
 * around it, and the phone, whose alarms go off by real time whether the app is open or not.
 */
import type { StopEstimateDto } from '@vr/core';
import { act, createElement } from 'react';
// @ts-expect-error: react-dom comes without types
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markReminded, type Follow } from '../src/lib/follows';
import { createI18n } from '../src/lib/i18n';
import { clockSample, serverNowMs } from '../src/lib/live-sync';
import { alertTag, type Alert } from '../src/lib/notify';
import { createReminderAlarms, type ReminderAlarms } from '../src/lib/reminder-alarm';
import { BoardingReminders } from '../src/state/reminders';

const app = vi.hoisted(() => {
  // Just enough of a DOM for react-dom: the component shows nothing.
  const noop = () => {};
  const element = { addEventListener: noop, removeEventListener: noop };
  const document: Record<string, unknown> = { ...element, nodeType: 9, activeElement: null };
  const window = { ...element, document, HTMLIFrameElement: class {} };
  document.defaultView = window;
  Object.assign(globalThis, { window, IS_REACT_ACT_ENVIRONMENT: true });
  return {
    container: { ...element, nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: document, textContent: '' },
    live: { demo: false, speed: 1, epoch: '', serverNow: () => new Date() },
    clockRead: 0,
    run: { data: undefined as unknown, isFetching: false, isPlaceholderData: false, isError: false },
    alertsOn: true,
    follows: [] as Follow[],
    mark: (_code: string, _date: string, _epoch: string) => {},
    show: (_alert: Alert) => {},
    alarms: undefined as unknown as ReminderAlarms,
    question: null as Promise<void> | null,
    stations: new Map([['HUE', { nameVi: 'Huế' }], ['DNA', { nameVi: 'Đà Nẵng' }]]),
    t: undefined as unknown,
  };
});
vi.mock('../src/state/live', () => ({ useLiveStatus: () => app.live }));
vi.mock('../src/state/queries', () => ({
  useClock: () => ({ dataUpdatedAt: app.clockRead }),
  useStationIndex: () => app.stations,
  useTrainLive: () => app.run,
}));
vi.mock('../src/state/settings', () => ({ useSettings: () => ({ lang: 'vi', notifyEnabled: app.alertsOn }) }));
vi.mock('../src/state/follows', () => {
  const markReminded: typeof app.mark = (...run) => app.mark(...run);
  return { useFollows: () => ({ follows: app.follows, markReminded }) };
});
vi.mock('../src/state/alerts', () => ({ sendReminder: (alert: Alert) => app.show(alert) }));
vi.mock('../src/state/notifications', () => ({
  openQuestion: () => app.question,
  reminderAlarms: {
    set: (...a: Parameters<ReminderAlarms['set']>) => app.alarms.set(...a),
    cancel: (...a: Parameters<ReminderAlarms['cancel']>) => app.alarms.cancel(...a),
    forget: (...a: Parameters<ReminderAlarms['forget']>) => app.alarms.forget(...a),
    claim: (...a: Parameters<ReminderAlarms['claim']>) => app.alarms.claim(...a),
  },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: app.t }) }));

/** A time on 25/12 in Vietnam. */
const at = (hhmm: string) => Date.parse(`2026-12-25T${hhmm}:00+07:00`);
const clock = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(11, 19);

/** What a reminder reads of a stop. */
const stop = (stationCode: string, expected: string, delayMin = 0) =>
  ({ stationCode, expectedAt: new Date(at(expected)).toISOString(), delayMin, passed: false }) as StopEstimateDto;
const answer = (...stops: StopEstimateDto[]) => ({ data: { stops: [...stops, stop('SGO', '23:10')] }, isFetching: false, isPlaceholderData: false, isError: false });
const se1 = (fromCode: string): Follow => ({ trainCode: 'SE1', serviceDate: '2026-12-24', fromCode, addedAt: new Date(at('07:00')).toISOString() });

/** What the passenger got, in order. */
let got: string[];
const phone = { alarms: new Map<string, { title: string; at: number }>(), tray: [] as string[], notes: null as string | null, mayNotify: true };
/** Lets the alarms go off that are due by `now`. Nobody sees them while the phone is off or the app may not notify. */
const phoneRunsTo = (now: number, seen = phone.mayNotify) => {
  for (const [tag, alarm] of [...phone.alarms])
    if (alarm.at <= now) {
      phone.alarms.delete(tag);
      if (!seen) continue;
      phone.tray.push(tag);
      got.push(`${clock(alarm.at)} the phone: ${alarm.title}`);
    }
};

let root: { render(node: unknown): void; unmount(): void } | null = null;
let changed = false;
const render = async () => {
  do {
    changed = false;
    await act(async () => root!.render(createElement(BoardingReminders)));
  } while (changed);
};
const start = () => {
  app.alarms = createReminderAlarms({
    set: async (alert, date) => phone.alarms.set(alertTag(alert), { title: alert.title, at: date.getTime() }),
    cancel: async (tag) => phone.alarms.delete(tag),
    pending: async () => [...phone.alarms.keys()],
    inTray: async () => phone.tray,
    dismiss: async (tag) => {
      phone.tray = phone.tray.filter((t) => t !== tag);
    },
    mayNotify: async () => phone.mayNotify,
    load: async () => phone.notes,
    save: async (notes) => {
      phone.notes = notes;
    },
  });
  root = createRoot(app.container);
};
/** The app is on screen until `until`. */
const open = async (until: number) => {
  if (!root) start();
  await render();
  while (Date.now() < until) {
    await act(async () => vi.advanceTimersByTime(Math.min(1000, until - Date.now())));
    if (changed) await render();
    phoneRunsTo(Date.now());
  }
};
const close = () => {
  act(() => root?.unmount());
  root = null;
};
/** Nothing of the app runs until `until`: it is closed, or in the background. */
const away = (until: number) => {
  vi.setSystemTime(until);
  phoneRunsTo(until);
};
/** The phone is switched off until `until`: it drops the alarms it missed. */
const switchedOff = (until: number) => {
  close();
  vi.setSystemTime(until);
  phoneRunsTo(until, false);
};
/** The passenger opens the reminder in the tray, which starts the app when it is closed. */
const openFromTray = () => {
  if (!root) start();
  app.alarms.noteOpened(phone.tray.pop()!);
};

/** The app hears the server's demo clock, which stands still between two steps. */
const demoClock = (hhmm: string) => {
  const sample = clockSample(new Date(at(hhmm)).toISOString(), 0, Date.now())!;
  app.live = { demo: true, speed: sample.speed, epoch: 'hai-van-x1', serverNow: () => new Date(serverNowMs(sample, Date.now())) };
  app.clockRead++;
};

const i18n = createI18n('vi');
app.t = (key: string, params: Record<string, string>) => i18n.t(key, params);
app.mark = (...run) => {
  app.follows = markReminded(app.follows, ...run);
  changed = true;
};
app.show = (alert) => {
  if (!alert.bannerOnly && phone.mayNotify) phone.tray.push(alertTag(alert));
  got.push(`${clock(app.live.serverNow().getTime())} the app${alert.bannerOnly ? ', banner only' : ''}: ${alert.title}`);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  got = [];
  phone.alarms.clear();
  phone.tray = [];
  phone.notes = null;
  phone.mayNotify = true;
  app.live = { demo: false, speed: 1, epoch: '', serverNow: () => new Date() };
  app.question = null;
  app.alertsOn = true;
  app.follows = [se1('HUE')];
  app.run = answer(stop('HUE', '10:30'));
});
afterEach(() => {
  close();
  vi.useRealTimers();
});

describe('the boarding reminder in real time', () => {
  it('comes once from an open app, just before the phone would', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:47'));
    expect(got).toEqual(['09:44:55 the app: SE1 rời Huế lúc 10:30']);
    expect(phone.alarms.size).toBe(0);
  });

  it('comes from the phone while the app is closed, and is not repeated on opening it', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    away(at('09:50'));
    await open(at('09:52'));
    expect(got).toEqual(['09:45:00 the phone: SE1 rời Huế lúc 10:30']);
  });

  it.each(['closed', 'in the background'])('does not come back to the tray after it was swiped away, the app %s', async (how) => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    if (how === 'closed') close();
    away(at('09:50'));
    phone.tray = [];
    await open(at('09:52'));
    expect(got.map((x) => x.slice(9))).toEqual(['the phone: SE1 rời Huế lúc 10:30', 'the app, banner only: SE1 rời Huế lúc 10:30']);
    expect(phone.tray).toEqual([]);
  });

  it('comes at once when alerts are switched on again', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    app.alertsOn = false;
    await open(at('09:50'));
    expect([got, phone.alarms.size]).toEqual([[], 0]);
    app.alertsOn = true;
    await open(at('09:51'));
    expect(got).toEqual(['09:50:00 the app: SE1 rời Huế lúc 10:30']);
  });

  it('still comes from an open app that lost its connection', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    app.run = { ...app.run, isError: true };
    await open(at('09:47'));
    expect(got).toEqual(['09:44:55 the app: SE1 rời Huế lúc 10:30']);
  });
});

describe('the boarding reminder when the phone has given it and the train then turns out to be late', () => {
  const PHONE = '09:45:00 the phone: SE1 rời Huế lúc 10:30';
  /** The phone reminds at 09:45 with the app away, and the passenger does `what` with it. */
  const reminded = async (how: string, what: string) => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    if (how === 'closed') close();
    away(at('09:50'));
    if (what === 'opened') openFromTray();
    if (what === 'swiped away') phone.tray.pop();
  };

  describe.each(['closed', 'in the background'])('the app %s', (how) => {
    it.each(['in the tray', 'opened'])('does not come again: it is %s', async (what) => {
      await reminded(how, what);
      app.run = answer(stop('HUE', '10:50', 20));
      await open(at('10:51'));
      expect(got).toEqual([PHONE]);
      expect(phone.alarms.size).toBe(0);
    });

    it('comes once more in the banner only, by the new time, when it was swiped away', async () => {
      await reminded(how, 'swiped away');
      app.run = answer(stop('HUE', '10:50', 20));
      await open(at('10:51'));
      expect(got).toEqual([PHONE, '10:04:55 the app, banner only: SE1 rời Huế lúc 10:50']);
      expect(phone.tray).toEqual([]);
    });

    it.each(['in the tray', 'opened', 'swiped away'])('does not come from the phone again, with the app closed by then: it is %s', async (what) => {
      await reminded(how, what);
      app.run = answer(stop('HUE', '10:50', 20));
      await open(at('09:52'));
      close();
      away(at('10:50'));
      expect(got).toEqual([PHONE]);
    });

    it.each([
      ['in the tray', []],
      ['opened', []],
      ['swiped away', ['10:44:55 the app, banner only: SE1 rời Huế lúc 11:30']],
    ])('goes by the same rules when the delay is only known after the timetable time: it is %s', async (what, more) => {
      await reminded(how, what);
      away(at('10:31'));
      await open(at('10:32'));
      app.run = answer(stop('HUE', '11:30', 60));
      await open(at('10:35'));
      expect(phone.alarms.size).toBe(0);
      await open(at('11:31'));
      expect(got).toEqual([PHONE, ...more]);
    });
  });

  it('does not come from the phone again when alerts are switched off and on', async () => {
    await reminded('closed', 'swiped away');
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('09:52'));
    app.alertsOn = false;
    await open(at('09:53'));
    app.alertsOn = true;
    await open(at('09:54'));
    close();
    away(at('10:50'));
    expect(got).toEqual([PHONE]);
  });

  it('does not come again when it was still in the tray as the app was opened, and swiped away after', async () => {
    await reminded('closed', 'in the tray');
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('09:52'));
    phone.tray.pop();
    await open(at('10:51'));
    expect(got).toEqual([PHONE]);
  });

  it('still knows after a restart that it was opened, also when the app learned no times then', async () => {
    await reminded('closed', 'opened');
    const run = app.run;
    app.run = { ...run, data: undefined };
    await open(at('09:51'));
    close();
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('10:51'));
    expect(got).toEqual([PHONE]);
  });

  it('comes again when the passenger follows the run anew', async () => {
    await reminded('closed', 'in the tray');
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('09:52'));
    app.follows = [];
    await open(at('09:53'));
    app.follows = [se1('HUE')];
    await open(at('09:54'));
    close();
    away(at('10:10'));
    expect(got).toEqual([PHONE, '10:05:00 the phone: SE1 rời Huế lúc 10:50']);
  });

  it.each(['in the tray', 'opened'])('comes at once when they follow the run anew from a station it leaves soon: the old one is %s', async (what) => {
    app.run = answer(stop('HUE', '10:30'), stop('DNA', '10:32'));
    await reminded('closed', what);
    await open(at('09:51'));
    app.follows = [];
    await open(at('09:52'));
    expect(phone.tray).toEqual([]);
    app.follows = [se1('DNA')];
    await open(at('09:53'));
    expect(got).toEqual([PHONE, '09:52:00 the app: SE1 rời Đà Nẵng lúc 10:32']);
  });
});

describe('the boarding reminder when the phone has not given it', () => {
  it('is set again when the phone lost it before its time', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    phone.alarms.clear();
    await open(at('09:42'));
    close();
    away(at('09:50'));
    expect(got).toEqual(['09:45:00 the phone: SE1 rời Huế lúc 10:30']);
  });

  it('moves with the train when Android is late with it', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    vi.setSystemTime(at('09:50'));
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('09:52'));
    close();
    away(at('10:10'));
    expect(got).toEqual(['10:05:00 the phone: SE1 rời Huế lúc 10:50']);
  });

  it('does not come for a train that has left, when Android is late with it', async () => {
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    vi.setSystemTime(at('10:31'));
    await open(at('10:32'));
    expect([got, phone.alarms.size]).toEqual([[], 0]);
  });

  it.each([
    ['the phone was off', switchedOff, ', banner only'],
    ['the app may not notify', away, ''],
  ])('comes from the open app when nobody saw the alarm: %s', async (why, pass, where) => {
    phone.mayNotify = why === 'the phone was off';
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    pass(at('10:31'));
    // By the timetable the train has left; only now is it known to be late.
    await open(at('10:32'));
    app.run = answer(stop('HUE', '11:30', 60));
    await open(at('10:46'));
    expect(got).toEqual([`10:44:55 the app${where}: SE1 rời Huế lúc 11:30`]);
  });

  it('comes from the phone at the new time when the passenger lets the app notify before that', async () => {
    phone.mayNotify = false;
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    away(at('09:50'));
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('09:51'));
    phone.mayNotify = true;
    close();
    away(at('10:10'));
    expect(got).toEqual(['10:05:00 the phone: SE1 rời Huế lúc 10:50']);
  });

  it('comes when a train the timetable had gone turns out to be late', async () => {
    vi.setSystemTime(at('10:31'));
    await open(at('10:32'));
    app.run = answer(stop('HUE', '11:30', 60));
    await open(at('10:46'));
    expect(got).toEqual(['10:44:55 the app: SE1 rời Huế lúc 11:30']);
  });

  it('comes when what the app noted cannot be read', async () => {
    phone.notes = '{"SE1';
    vi.setSystemTime(at('09:40'));
    await open(at('09:41'));
    close();
    phone.notes = '{"SE1';
    away(at('09:43'));
    await open(at('09:47'));
    expect(got).toEqual(['09:44:55 the app: SE1 rời Huế lúc 10:30']);
  });
});

describe('the boarding reminder while the passenger is asked whether the app may notify', () => {
  /** The question is on screen from now on; gives how to answer it. */
  const ask = () => {
    let done = () => {};
    app.question = new Promise((resolve) => (done = resolve));
    return () =>
      act(async () => {
        app.question = null;
        done();
      });
  };

  it('waits for the answer, and then comes once', async () => {
    vi.setSystemTime(at('09:50'));
    const answered = ask();
    await open(at('09:53'));
    expect([got, app.follows[0]!.remindedIn]).toEqual([[], undefined]);
    await answered();
    await open(at('09:55'));
    expect(got).toEqual(['09:53:00 the app: SE1 rời Huế lúc 10:30']);
  });

  it('does not come when the train has left by the time they answer', async () => {
    vi.setSystemTime(at('10:28'));
    const answered = ask();
    await open(at('10:31'));
    await answered();
    await open(at('10:33'));
    expect(got).toEqual([]);
  });

  it('goes by the time the train is expected at when they answer', async () => {
    vi.setSystemTime(at('09:50'));
    const answered = ask();
    await open(at('09:51'));
    app.run = answer(stop('HUE', '10:50', 20));
    await open(at('09:52'));
    await answered();
    await open(at('10:06'));
    expect(got).toEqual(['10:04:55 the app: SE1 rời Huế lúc 10:50']);
  });

  it('comes for every run that is due by then', async () => {
    vi.setSystemTime(at('09:50'));
    app.follows = [se1('HUE'), { ...se1('HUE'), trainCode: 'SE3' }];
    const answered = ask();
    await open(at('09:51'));
    await answered();
    await open(at('09:52'));
    expect(got).toEqual(['09:51:00 the app: SE1 rời Huế lúc 10:30', '09:51:00 the app: SE3 rời Huế lúc 10:30']);
  });

  it('does not keep the phone from holding the alarm of a run that is not due yet', async () => {
    vi.setSystemTime(at('09:00'));
    ask();
    await open(at('09:01'));
    expect(phone.alarms.size).toBe(1);
  });
});

describe('the boarding reminder on the demo clock', () => {
  beforeEach(() => {
    vi.setSystemTime(at('20:00'));
    app.follows = [se1('DNA')];
  });

  it('waits for the step it is due at, also when the connection is lost for minutes', async () => {
    demoClock('13:50');
    app.run = answer(stop('DNA', '14:39', 70));
    await open(at('20:06'));
    expect(got).toEqual([]);
    demoClock('13:52');
    app.run = answer(stop('DNA', '14:37', 68));
    await open(at('20:07'));
    expect(got).toEqual(['13:52:00 the app: SE1 rời Đà Nẵng lúc 14:37']);
  });

  it('is not left to the phone, whose alarms go by real time', async () => {
    app.run = answer(stop('DNA', '21:30'));
    await open(at('20:01'));
    expect(phone.alarms.size).toBe(1);
    demoClock('13:50');
    await open(at('20:02'));
    expect(phone.alarms.size).toBe(0);
  });

  it('starts afresh for a run the phone has reminded of in real time', async () => {
    app.run = answer(stop('DNA', '20:46'));
    await open(at('20:00') + 30_000);
    away(at('20:02'));
    phone.tray.pop();
    demoClock('13:52');
    app.run = answer(stop('DNA', '14:37', 68));
    await open(at('20:03'));
    expect(got).toEqual(['20:01:00 the phone: SE1 rời Đà Nẵng lúc 20:46', '13:52:00 the app: SE1 rời Đà Nẵng lúc 14:37']);
  });

  it('does not go by the old times when the clock has moved and the run could not be fetched', async () => {
    demoClock('12:32');
    const before = answer(stop('DNA', '13:39', 10));
    app.run = before;
    await open(at('20:01'));
    demoClock('12:54');
    app.run = { ...before, isFetching: true };
    await open(at('20:02'));
    app.run = { ...before, isError: true };
    await open(at('20:03'));
    expect(got).toEqual([]);
  });
});
