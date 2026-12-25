/**
 * Drives `buildNotices` over a whole operations feed. Pure: the API (`GET
 * /notices`), the scenario controls and anything else that turns feed rows
 * into notices use this one function, so the same feed always gives the same
 * notices with the same ids.
 */
import type { Incident, NoticeDto, RunEvent } from './live-types';
import { runState } from './live';
import type { NetworkStation } from './network';
import { buildNotices, compareFeedItems, type FeedItem, type NoticeContext } from './notices';
import { affectedRuns } from './route-impact';
import type { Train } from './schedule';

/** The timetable a feed is about. */
export type FeedEnv = {
  /** Trains by code; reports about other codes give no run notices. */
  trains: ReadonlyMap<string, Train>;
  /** The line `train` runs on, in increasing km. */
  lineOf: (train: Train) => NetworkStation[];
  /** Station display name; defaults to the names on the trains' lines, then the code. */
  stationName?: (code: string, lang: 'vi' | 'en') => string;
  /** See `NoticeContext.kmText`. */
  kmText?: NoticeContext['kmText'];
};

type RunItem = Extract<FeedItem, { kind: 'run' }>;

/**
 * Every notice the feed yields, in feed order. Items are sorted with
 * `compareFeedItems`; each is built with the feed up to and including it as
 * history, run states at the item's instant from only those items, and each
 * incident as known at that point (its updates in that history).
 *
 * `since` leaves out the notices at or before it, without the work of building them.
 */
export function noticesFromFeed(items: readonly FeedItem[], env: FeedEnv, since?: Date): NoticeDto[] {
  const feed = [...items].sort(compareFeedItems);
  const lines = new Set([...env.trains.values()].map((t) => env.lineOf(t)));
  const names = new Map([...lines].flat().map((s) => [s.code, s]));
  const stationName =
    env.stationName ??
    ((code: string, lang: 'vi' | 'en') => {
      const s = names.get(code);
      return s ? (lang === 'vi' ? s.nameVi : s.nameEn) : code;
    });

  const known = new Map<string, Incident>();
  const reports: RunItem[] = [];
  const out: NoticeDto[] = [];
  feed.forEach((item, i) => {
    if (item.kind === 'incident') {
      const before = known.get(item.incident.id)?.updates ?? [];
      known.set(item.incident.id, { ...item.incident, updates: [...before, item.update] });
    } else reports.push(item);
    if (since && item.at.getTime() <= since.getTime()) return;
    const history = feed.slice(0, i + 1);
    const ctx: NoticeContext = {
      history,
      runAfter(trainCode, serviceDate) {
        const train = env.trains.get(trainCode);
        if (!train) return null;
        const events: RunEvent[] = reports
          .filter((r) => r.trainCode === trainCode && r.serviceDate === serviceDate)
          .map((r) => r.event);
        return runState({ train, serviceDate, line: env.lineOf(train), events, incidents: known }, item.at);
      },
      affectedBy(incidentId) {
        const incident = known.get(incidentId);
        if (!incident) return [];
        // A delay published with the news has the same instant but comes later in the feed.
        return affectedRuns(incident.origin === 'news' ? feed : history, incident, env, item.at);
      },
      stationName,
      kmText: env.kmText,
    };
    out.push(...buildNotices(item, ctx));
  });
  return out;
}
