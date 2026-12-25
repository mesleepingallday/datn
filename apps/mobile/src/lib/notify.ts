import { isValidLocalDate, runKey, type NoticeDto } from '@vr/core';
import { followKey, type Follow } from './follows';
import { vnTime } from './live-format';

export type Alert = {
  id: string;
  runKey: string;
  title: string;
  body: string;
  trainCode: string;
  serviceDate: string;
  /** A boarding reminder: it stands beside the run's latest notice. */
  reminder?: true;
  /** Not for the phone's tray, which most likely had it already. */
  bannerOnly?: true;
};

export type AlertOpts = {
  lang: 'vi' | 'en';
  /** i18n `t`, for the `notify.here` / `expectedAt` / `expectedUnknown` lines. */
  t(key: string, params: Record<string, string>): string;
  seen: ReadonlySet<string>;
  now: Date;
  maxAgeMin?: number;
  stationName(code: string): string;
};

/** The local notification to show for `notice`, or null when it is not for a followed run, seen, or stale. */
export function alertFor(notice: NoticeDto, follows: readonly Follow[], opts: AlertOpts): Alert | null {
  const { lang, t, seen, now, maxAgeMin = 10, stationName } = opts;
  if (seen.has(notice.id)) return null;
  const at = Date.parse(notice.at);
  if (Number.isNaN(at) || now.getTime() - at > maxAgeMin * 60_000) return null;

  const affected = new Set(notice.affected.map((a) => runKey(a.trainCode, a.serviceDate)));
  const follow = follows.find((f) => affected.has(followKey(f)));
  if (!follow) return null;

  const title = lang === 'en' ? notice.titleEn : notice.titleVi;
  let body = lang === 'en' ? notice.bodyEn : notice.bodyVi;
  if (follow.toCode) {
    const exp = notice.expected.find((e) => e.stationCode === follow.toCode);
    if (exp) {
      const name = stationName(follow.toCode);
      // An older API gives one time per stop, and no `here`.
      const arriveAt = exp.expectedArriveAt ?? exp.expectedAt;
      const time = arriveAt ? vnTime(arriveAt) : null;
      const extra = exp.here
        ? t('notify.here', { station: name })
        : time
          ? t('notify.expectedAt', { station: name, time })
          : t('notify.expectedUnknown', { station: name });
      body = body ? `${body} ${extra}` : extra;
    }
  }
  return {
    id: notice.id,
    runKey: followKey(follow),
    title,
    body,
    trainCode: follow.trainCode,
    serviceDate: follow.serviceDate,
  };
}

/** The train detail route for an alert's run. */
export function alertHref(a: Pick<Alert, 'trainCode' | 'serviceDate'>): `/train/${string}` {
  return `/train/${encodeURIComponent(a.trainCode)}?service=${a.serviceDate}`;
}

export type AlertTarget = { trainCode: string; serviceDate: string };

/** What a system notification carries, so a tap can open the run. */
export function alertData(a: Pick<Alert, 'trainCode' | 'serviceDate'>): Record<string, string> {
  return { trainCode: a.trainCode, serviceDate: a.serviceDate };
}

/** Reads a tapped notification's data back; null when it is not one of ours or malformed. */
export function alertFromData(data: unknown): AlertTarget | null {
  if (!data || typeof data !== 'object') return null;
  const { trainCode, serviceDate } = data as Record<string, unknown>;
  if (typeof trainCode !== 'string' || !/^[A-Za-zĐđ0-9]{1,12}$/.test(trainCode)) return null;
  if (typeof serviceDate !== 'string' || !isValidLocalDate(serviceDate)) return null;
  return { trainCode, serviceDate };
}

/** An alert's place in the phone's tray: a newer one with the same tag replaces it. */
export function alertTag(a: Pick<Alert, 'runKey' | 'reminder'>): string {
  return a.reminder ? `${a.runKey}|remind` : a.runKey;
}

/**
 * The alerts for the banner, the one on screen first. A notice takes the place of the last one, as in
 * the tray; a reminder waits its turn and is not cut short.
 */
export function queueAlert(queue: readonly Alert[], a: Alert): Alert[] {
  const i = a.reminder ? -1 : queue.findIndex((x) => !x.reminder);
  return i < 0 ? [...queue, a] : queue.map((x, j) => (j === i ? a : x));
}
