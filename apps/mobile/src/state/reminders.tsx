import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { followKey, type Follow } from '../lib/follows';
import { localName } from '../lib/i18n';
import { alertTag } from '../lib/notify';
import { EARLY_MS, reminderFor } from '../lib/reminder';
import { sendReminder } from './alerts';
import { useFollows } from './follows';
import { useLiveStatus } from './live';
import { openQuestion, reminderAlarms } from './notifications';
import { useClock, useStationIndex, useTrainLive } from './queries';
import { useSettings } from './settings';

/** The longest an open app goes without looking at the clock again. */
const LOOK_MS = 60_000;

const tagOf = (f: Follow) => alertTag({ runKey: followKey(f), reminder: true });

/**
 * Mount once inside the app; shows nothing itself. Tells the passenger of each followed run, once,
 * to pack and go to the station before the train leaves there.
 */
export function BoardingReminders() {
  const { notifyEnabled } = useSettings();
  const { epoch } = useLiveStatus();
  const { follows } = useFollows();

  // No longer followed, or alerts switched off: the phone must not remind any more.
  const held = useRef<string[]>([]);
  useEffect(() => {
    const tags = notifyEnabled ? follows.map(tagOf) : [];
    for (const tag of held.current) if (!tags.includes(tag)) void reminderAlarms.cancel(tag);
    held.current = tags;
  }, [follows, notifyEnabled]);

  // Before the first reading it is not known which clock the server runs on.
  if (!notifyEnabled || epoch === null) return null;
  return follows
    .filter((f) => f.remindedIn !== epoch)
    .map((f) => <BoardingReminder key={followKey(f)} follow={f} epoch={epoch} />);
}

function BoardingReminder({ follow, epoch }: { follow: Follow; epoch: string }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const { demo, speed, serverNow } = useLiveStatus();
  const { markReminded } = useFollows();
  const index = useStationIndex();
  const live = useTrainLive(follow.trainCode, follow.serviceDate);
  // Right after a clock step the run in hand is still the old one, and stays so when fetching it fails; with the
  // new time it would remind wrongly.
  const stale = live.isFetching || live.isPlaceholderData || (demo && live.isError);
  const run = stale ? undefined : live.data;
  // A step can also move the clock and leave the run as it was.
  const { dataUpdatedAt: clockRead } = useClock();
  const [look, setLook] = useState(0);

  useEffect(() => {
    if (!run || index.size === 0) return;
    const tag = tagOf(follow);
    // The phone's alarm goes by real time, which the demo clock does not.
    if (demo) void reminderAlarms.cancel(tag);

    const now = serverNow();
    const r = reminderFor(follow, run, {
      now,
      t: (key, params) => t(key, params),
      stationName: (code) => {
        const s = index.get(code);
        return s ? localName(s, lang) : code;
      },
    });
    // With no time known, an alarm already set stays: too early is better than not at all.
    if (r.state === 'unknown') return;
    const mark = () => markReminded(follow.trainCode, follow.serviceDate, epoch);
    if (r.state === 'left') {
      // If the phone reminded them, that was it, also when the train turns out to be late after all.
      void reminderAlarms.cancel(tag).then((reminded) => reminded && mark());
      return;
    }
    if (r.state === 'due') {
      // Behind the question whether the app may notify nobody sees the banner, and the tray takes nothing yet.
      const question = openQuestion();
      if (question) {
        void question.then(() => setLook((n) => n + 1));
        return;
      }
      // Marked first, so that looking again cannot remind twice.
      mark();
      void reminderAlarms.claim(tag).then((showIn) => {
        if (showIn !== 'nowhere') sendReminder(showIn === 'banner' ? { ...r.alert, bannerOnly: true } : r.alert);
      });
      return;
    }

    const left = r.at - now.getTime();
    if (!demo) void reminderAlarms.set(r.alert, r.at, new Date(Date.now() + left)).then((reminded) => reminded && mark());
    const wait = Math.min(LOOK_MS, Math.max(1000, (left - EARLY_MS) / speed));
    const timer = setTimeout(() => setLook((n) => n + 1), wait);
    return () => clearTimeout(timer);
  }, [run, index, follow, epoch, demo, speed, serverNow, lang, t, markReminded, clockRead, look]);

  return null;
}
