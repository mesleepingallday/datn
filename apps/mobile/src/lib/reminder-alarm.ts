import { alertTag, type Alert } from './notify';

/** What a boarding reminder needs of the phone (expo-notifications in the app). */
export type Phone = {
  /** Shows the alert at `date`, also with the app closed; replaces an alarm with the same tag. */
  set(alert: Alert, date: Date): Promise<unknown>;
  cancel(tag: string): Promise<unknown>;
  /** Tags of the notifications in the tray now. */
  inTray(): Promise<readonly string[]>;
};

export type ReminderAlarms = ReturnType<typeof createReminderAlarms>;

/** The boarding reminders the phone holds as alarms, so they come with the app closed. */
export function createReminderAlarms(phone: Phone) {
  // What each alarm was last set to, null once cancelled. A tag not in here may be from an earlier run of the app.
  const held = new Map<string, string | null>();
  const opened = new Set<string>();

  // One call after the other, so that a cancel cannot overtake the set before it.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(call: () => Promise<T>, onError: () => T): Promise<T> => {
    const result = last.then(call).catch(onError);
    last = result;
    return result;
  };

  return {
    /**
     * Sets the alarm, or moves it; the same reminder again does nothing. `at` is the server time it
     * stands for and `date` that moment on this phone, which drifts a little with each clock reading.
     */
    async set(alert: Alert, at: number, date: Date): Promise<void> {
      const tag = alertTag(alert);
      const what = `${at}|${alert.title}|${alert.body}`;
      if (held.get(tag) === what) return;
      held.set(tag, what);
      await inTurn<unknown>(() => phone.set(alert, date), () => held.delete(tag));
    },

    async cancel(tag: string): Promise<void> {
      if (held.get(tag) === null) return;
      held.set(tag, null);
      await inTurn<unknown>(() => phone.cancel(tag), () => held.delete(tag));
    },

    /** Takes a due reminder back, for the app to show; false when the passenger has had it from the phone. */
    claim(tag: string): Promise<boolean> {
      held.set(tag, null);
      return inTurn(
        async () => {
          await phone.cancel(tag);
          return !opened.has(tag) && !(await phone.inTray()).includes(tag);
        },
        () => true,
      );
    },

    /** The passenger opened this notification, which takes it out of the tray. */
    noteOpened(tag: string): void {
      opened.add(tag);
    },

    /** A new demo scenario: what was opened before was another reminder. */
    forgetOpened(): void {
      opened.clear();
    },
  };
}

/**
 * How the phone shows a notification that comes while the app is open. One the app posts only goes to
 * the tray, as the in-app banner shows it. An alarm (its trigger has a type) goes off by then only when
 * the app could not remind by itself, for example without a connection, so the phone has to.
 */
export function shownWhileOpen(trigger: unknown) {
  const alarm = typeof trigger === 'object' && trigger !== null && 'type' in trigger;
  return { shouldShowBanner: alarm, shouldShowList: true, shouldPlaySound: alarm, shouldSetBadge: false };
}
