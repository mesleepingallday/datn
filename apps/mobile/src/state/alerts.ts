import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { localName } from '../lib/i18n';
import { alertFor, type Alert } from '../lib/notify';
import { useFollows } from './follows';
import { useLiveStatus } from './live';
import { useStationIndex } from './queries';
import { useSettings } from './settings';

/** No dedupe here: LiveProvider hands each notice to subscribers once. */
const NO_SEEN: ReadonlySet<string> = new Set();

// A module store, so no provider is needed.
const reminderListeners = new Set<(a: Alert) => void>();

/** Hands a due boarding reminder to every `useFollowedAlerts`: the banner and, on a phone, the tray. */
export function sendReminder(alert: Alert): void {
  for (const fn of reminderListeners) fn(alert);
}

/**
 * Calls `onAlert` for each fresh notice on a followed run while alerts are on in Settings and for
 * each boarding reminder, and `onEpoch` when the demo epoch changes (every alert shown so far is
 * then out of date).
 */
export function useFollowedAlerts(onAlert: (a: Alert) => void, onEpoch?: () => void): void {
  const { t } = useTranslation();
  const { lang, notifyEnabled } = useSettings();
  const { follows } = useFollows();
  const { subscribeNotices, subscribeEpoch, serverNow } = useLiveStatus();
  const index = useStationIndex();
  const latest = useRef({ t, lang, notifyEnabled, follows, index, serverNow, onAlert, onEpoch });
  latest.current = { t, lang, notifyEnabled, follows, index, serverNow, onAlert, onEpoch };

  useEffect(
    () =>
      subscribeNotices((notice) => {
        const l = latest.current;
        if (!l.notifyEnabled) return;
        const alert = alertFor(notice, l.follows, {
          lang: l.lang,
          t: (key, params) => l.t(key, params),
          seen: NO_SEEN,
          now: l.serverNow(),
          stationName: (code) => {
            const s = l.index.get(code);
            return s ? localName(s, l.lang) : code;
          },
        });
        if (alert) l.onAlert(alert);
      }),
    [subscribeNotices],
  );
  useEffect(() => {
    const fn = (a: Alert) => latest.current.onAlert(a);
    reminderListeners.add(fn);
    return () => {
      reminderListeners.delete(fn);
    };
  }, []);
  useEffect(() => subscribeEpoch(() => latest.current.onEpoch?.()), [subscribeEpoch]);
}
