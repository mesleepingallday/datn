import { alertTag, type Alert } from './notify';

/** What a boarding reminder needs of the phone (expo-notifications and AsyncStorage in the app). */
export type Phone = {
  /** Shows the alert at `date`, also with the app closed; replaces an alarm with the same tag. */
  set(alert: Alert, date: Date): Promise<unknown>;
  cancel(tag: string): Promise<unknown>;
  /** Tags of the alarms still to go off. */
  pending(): Promise<readonly string[]>;
  /** Tags of the notifications in the tray now. */
  inTray(): Promise<readonly string[]>;
  /** Takes a notification out of the tray. */
  dismiss(tag: string): Promise<unknown>;
  /** Whether it shows what the app gives it. Without the permission an alarm goes off and nobody sees it. */
  mayNotify(): Promise<boolean>;
  /** What was last saved, also by an earlier run of the app; null when nothing was. */
  load(): Promise<string | null>;
  save(notes: string): Promise<unknown>;
};

/** Where the app still has to show a due reminder: its banner and the tray, only its banner, or not at all. */
export type ShowIn = 'everywhere' | 'banner' | 'nowhere';

/** An alarm the phone was given: when it goes off, and whether the passenger opened it since. */
type Note = { tag: string; time: number; opened: boolean };

/** A read of the notes that hangs must not hold up the reminders: past this, go on without them. */
const READ_TIMEOUT_MS = 1500;

export type ReminderAlarms = ReturnType<typeof createReminderAlarms>;

/** The boarding reminders the phone holds as alarms, so they come with the app closed. */
export function createReminderAlarms(phone: Phone) {
  // What each alarm was last set to, null once cancelled. A tag not in here may be from an earlier run of the app.
  const held = new Map<string, string | null>();
  // When each alarm goes off. The phone does not tell the app that one did, so this is saved over a restart.
  const times = new Map<string, number>();
  const opened = new Set<string>();

  const load = async () => {
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), READ_TIMEOUT_MS));
    const notes: Note[] = JSON.parse((await Promise.race([phone.load(), timeout])) ?? '[]');
    for (const { tag, time, opened: wasOpened } of notes) {
      times.set(tag, time);
      if (wasOpened) opened.add(tag);
    }
  };
  const save = () => {
    const notes = [...times].map(([tag, time]): Note => ({ tag, time, opened: opened.has(tag) }));
    phone.save(JSON.stringify(notes)).catch(() => {});
  };

  // One call after the other, so that a cancel cannot overtake the set before it.
  let last: Promise<unknown> = load().catch(() => {});
  const inTurn = <T>(call: () => Promise<T>, onError: () => T): Promise<T> => {
    const result = last.then(call).catch(onError);
    last = result;
    return result;
  };

  /**
   * Whether the phone gave this reminder, as far as can be told. Not one that Android is late with, which is still
   * pending, one the phone lost before its time, or any while the app may not notify.
   */
  const wentOff = async (tag: string) =>
    (times.get(tag) ?? Infinity) <= Date.now() && !(await phone.pending()).includes(tag) && (await phone.mayNotify());
  const passengerHas = async (tag: string) => opened.has(tag) || (await phone.inTray()).includes(tag);
  /** Takes the alarm from the phone, and its note with it. */
  const drop = async (tag: string) => {
    await phone.cancel(tag);
    if (times.delete(tag)) save();
  };

  return {
    /**
     * Sets the alarm, or moves it; the same reminder again does nothing. `at` is the server time it
     * stands for and `date` that moment on this phone, which drifts a little with each clock reading.
     * One that went off is not set again: a passenger is reminded once. Gives whether they have that one for certain.
     */
    async set(alert: Alert, at: number, date: Date): Promise<boolean> {
      const tag = alertTag(alert);
      const what = `${at}|${alert.title}|${alert.body}`;
      if (held.get(tag) === what) return false;
      held.set(tag, what);
      return inTurn(
        async () => {
          if (await wentOff(tag)) return passengerHas(tag);
          await phone.set(alert, date);
          times.set(tag, date.getTime());
          opened.delete(tag);
          save();
          return false;
        },
        () => {
          held.delete(tag);
          return false;
        },
      );
    },

    /**
     * The phone must not remind for now: the train has left, or alerts are off. One that went off stays noted, so
     * that it does not come a second time should the train turn out to be late, or alerts be switched on again.
     */
    async cancel(tag: string): Promise<void> {
      if (held.get(tag) === null) return;
      held.set(tag, null);
      await inTurn(
        async () => {
          if (!(await wentOff(tag))) await drop(tag);
        },
        () => void held.delete(tag),
      );
    },

    /** The run is no longer followed: takes the reminder back from everywhere, so that following again starts afresh. */
    async forget(tag: string): Promise<void> {
      held.set(tag, null);
      await inTurn(
        async () => {
          await drop(tag);
          opened.delete(tag);
          await phone.dismiss(tag);
        },
        () => void held.delete(tag),
      );
    },

    /**
     * Takes a due reminder back and says where the app still has to show it. Not where the passenger has it from
     * the phone already. An alarm that went off and is gone was swiped away, or the phone was off at the time: the
     * two look the same, so only the banner shows it then.
     */
    claim(tag: string): Promise<ShowIn> {
      held.set(tag, null);
      return inTurn<ShowIn>(
        async () => {
          const gone = await wentOff(tag);
          await drop(tag);
          if (await passengerHas(tag)) return 'nowhere';
          return gone ? 'banner' : 'everywhere';
        },
        () => {
          held.delete(tag);
          return 'everywhere';
        },
      );
    },

    /** The passenger opened this notification, which takes it out of the tray. */
    noteOpened(tag: string): void {
      opened.add(tag);
      void inTurn(async () => save(), () => {});
    },

    /** A new demo scenario: what was opened before was another reminder. */
    forgetOpened(): void {
      opened.clear();
      void inTurn(async () => save(), () => {});
    },
  };
}

/**
 * How the phone shows a notification that comes while the app is open. One the app posts only goes to
 * the tray, as the in-app banner shows it. An alarm (its trigger has a type) goes off by then only when
 * the app could not remind by itself, for example when it was started without a connection, so the phone has to.
 */
export function shownWhileOpen(trigger: unknown) {
  const alarm = typeof trigger === 'object' && trigger !== null && 'type' in trigger;
  return { shouldShowBanner: alarm, shouldShowList: true, shouldPlaySound: alarm, shouldSetBadge: false };
}
