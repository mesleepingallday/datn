import { runKey, type NoticeDto } from '@vr/core';
import { followKey, type Follow } from './follows';
import { vnTime } from './live-format';

export type Alert = {
  id: string;
  runKey: string;
  title: string;
  body: string;
  trainCode: string;
  serviceDate: string;
};

export type AlertOpts = {
  lang: 'vi' | 'en';
  seen: ReadonlySet<string>;
  now: Date;
  maxAgeMin?: number;
  stationName(code: string): string;
};

/** The local notification to show for `notice`, or null when it is not for a followed run, seen, or stale. */
export function alertFor(notice: NoticeDto, follows: readonly Follow[], opts: AlertOpts): Alert | null {
  const { lang, seen, now, maxAgeMin = 10, stationName } = opts;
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
      const time = exp.expectedAt ? vnTime(exp.expectedAt) : null;
      const extra =
        lang === 'en'
          ? `Expected at ${name} ${time ?? 'not yet known'}`
          : `Đến ${name} ${time ? `dự kiến ${time}` : 'chưa xác định'}`;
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
