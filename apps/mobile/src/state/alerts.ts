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

/**
 * Calls `onAlert` for each fresh notice on a followed run while alerts are on in Settings, and
 * `onEpoch` when the demo epoch changes (every alert shown so far is then out of date).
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
  useEffect(() => subscribeEpoch(() => latest.current.onEpoch?.()), [subscribeEpoch]);
}
