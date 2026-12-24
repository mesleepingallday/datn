import { describe, expect, it } from 'vitest';
import {
  affectedRuns,
  facesIncident,
  noticesFromFeed,
  type FeedItem,
  type Incident,
  type IncidentUpdate,
  type RunEvent,
  type Train,
} from '../src/index';
import { liveLine, liveSE3, liveSE4, vn } from './fixtures';

// liveSE3 (south) of 10 Dec: HUE Km 688 08:00 · DNA Km 791 10:00 · NTR Km 1315 20:00 · SGO 12/12 05:00.
// liveSE4 (north) of 10 Dec: NTR 03:00 · DNA 09:30 · HUE 11:30 · HNO 12/12 00:30.
const DATE = '2026-12-10';
const trains = new Map<string, Train>([
  ['SE3', liveSE3],
  ['SE4', liveSE4],
]);
const env = { trains, lineOf: () => liveLine };

const upd = (at: string, stage: IncidentUpdate['stage']): IncidentUpdate => ({
  at: vn(at),
  stage,
  messageVi: '',
  messageEn: '',
  expectedClearAt: null,
});
const news = (at: string, over: Partial<Incident> = {}): Incident => ({
  id: 'news-1',
  kind: 'landslide',
  km: 765,
  kmEnd: null,
  titleVi: 'Sạt lở',
  titleEn: 'Landslide',
  placeVi: '',
  placeEn: '',
  announcedAt: vn(at),
  updates: [upd(at, 'handling')],
  origin: 'news',
  expiresAt: new Date(vn(at).getTime() + 24 * 3_600_000),
  ...over,
});
const faces = (train: Train, incident: Incident, now: Date = incident.announcedAt, events: RunEvent[] = [], serviceDate = DATE) =>
  facesIncident({ train, serviceDate, line: liveLine, events }, incident, now);

describe('facesIncident', () => {
  it('southbound: before the point, not beyond it', () => {
    expect(faces(liveSE3, news('2026-12-11 08:14'))).toBe(true); // Km 700
    expect(faces(liveSE3, news('2026-12-11 10:11'))).toBe(false); // Km 800
  });

  it('northbound: before the point, not beyond it', () => {
    expect(faces(liveSE4, news('2026-12-11 09:20'))).toBe(true); // Km 800
    expect(faces(liveSE4, news('2026-12-11 10:30'))).toBe(false); // Km 740
  });

  it('looks at the publication instant, until the run is at its terminus', () => {
    const incident = news('2026-12-11 08:14');
    expect(faces(liveSE3, incident, vn('2026-12-11 23:00'))).toBe(true); // by the timetable it is past Km 765
    expect(faces(liveSE3, incident, vn('2026-12-12 05:00'))).toBe(false);
  });

  it('uses the reports known at publication', () => {
    const late: RunEvent = { kind: 'delay', at: vn('2026-12-11 08:00'), delayMin: 120 };
    expect(faces(liveSE3, news('2026-12-11 10:11'), undefined, [late])).toBe(true);
    const after: RunEvent = { ...late, at: vn('2026-12-11 10:20') };
    expect(faces(liveSE3, news('2026-12-11 10:11'), vn('2026-12-11 11:00'), [after])).toBe(false);
  });

  it('counts a run inside the section, in both directions, and none beyond it', () => {
    const section = (at: string) => news(at, { km: 750, kmEnd: 780 });
    expect(faces(liveSE3, section('2026-12-11 09:30'))).toBe(true); // Km 765
    expect(faces(liveSE3, section('2026-12-11 09:50'))).toBe(false); // Km 782
    expect(faces(liveSE4, section('2026-12-11 10:00'))).toBe(true); // Km 765
    expect(faces(liveSE4, section('2026-12-11 10:20'))).toBe(false); // Km 748
  });

  it('counts a run that has not departed only when its route crosses the section', () => {
    const at = '2026-12-10 12:00';
    expect(faces(liveSE3, news(at))).toBe(true);
    const toHue: Train = { ...liveSE3, stops: liveSE3.stops.slice(0, 3) };
    const fromDaNang: Train = { ...liveSE3, stops: liveSE3.stops.slice(3) };
    expect(faces(toHue, news(at))).toBe(false);
    expect(faces(fromDaNang, news(at))).toBe(false);
    // Routes that end where the section starts, or start where it ends, do not enter it.
    expect(faces(toHue, news(at, { km: 688, kmEnd: 791 }))).toBe(false);
    expect(faces(fromDaNang, news(at, { km: 688, kmEnd: 791 }))).toBe(false);
    // A point at the station where the run starts or ends.
    expect(faces(toHue, news(at, { km: 688 }))).toBe(true);
    expect(faces(fromDaNang, news(at, { km: 791 }))).toBe(true);
  });
});

describe('affectedRuns', () => {
  it('news: every candidate run that faces the incident, no stop report needed', () => {
    const runs = affectedRuns([], news('2026-12-11 09:20'), env, vn('2026-12-11 09:20'));
    expect(runs).toEqual([
      { trainCode: 'SE3', serviceDate: DATE },
      { trainCode: 'SE3', serviceDate: '2026-12-11' },
      { trainCode: 'SE4', serviceDate: DATE },
      { trainCode: 'SE4', serviceDate: '2026-12-11' },
    ]);
  });

  it('news: runs that leave less than 24 h later, not 12', () => {
    const at = '2026-12-11 06:00'; // SE3 and SE4 leave at 19:00
    const dates = (now: string) => affectedRuns([], news(at), env, vn(now)).filter((r) => r.trainCode === 'SE3').map((r) => r.serviceDate);
    expect(dates(at)).toEqual([DATE, '2026-12-11']);
    expect(dates('2026-12-11 19:00')).toEqual([DATE, '2026-12-11']);
    expect(dates('2026-12-11 19:01')).toEqual([DATE, '2026-12-11', '2026-12-12']);
  });

  it('news: a longer life of the incident adds no runs', () => {
    const incident = news('2026-12-11 06:00');
    const longer = { ...incident, expiresAt: vn('2026-12-20 06:00') };
    const now = vn('2026-12-11 06:00');
    expect(affectedRuns([], longer, env, now)).toEqual(affectedRuns([], incident, env, now));
  });

  it('news: none once the incident has expired', () => {
    const incident = news('2026-12-11 09:20');
    expect(affectedRuns([], incident, env, incident.expiresAt!)).toEqual([]);
  });

  it('news: only trains of the North–South line, though another line has the same km', () => {
    const SE29: Train = { ...liveSE3, code: 'SE29', lineId: 'QN' };
    const both = { ...env, trains: new Map([...trains, ['SE29', SE29]]) };
    const incident = news('2026-12-11 09:20');
    expect(affectedRuns([], incident, both, incident.announcedAt)).toEqual(affectedRuns([], incident, env, incident.announcedAt));
    const at = incident.announcedAt;
    const stop: FeedItem = {
      id: 'e1', at, kind: 'run', trainCode: 'SE29', serviceDate: DATE, event: { kind: 'stop', at, incidentId: 'news-1', expectedResumeAt: null },
    };
    expect(affectedRuns([stop], { ...incident, origin: 'scenario' }, both, at)).toEqual([{ trainCode: 'SE29', serviceDate: DATE }]);
  });

  it('scenario, or no origin: only the runs a stop report ties to it', () => {
    const stop: FeedItem = {
      id: 'e1',
      at: vn('2026-12-11 09:20'),
      kind: 'run',
      trainCode: 'SE3',
      serviceDate: DATE,
      event: { kind: 'stop', at: vn('2026-12-11 09:20'), incidentId: 'news-1', expectedResumeAt: null },
    };
    for (const origin of ['scenario', undefined] as const) {
      const { origin: _, ...rest } = news('2026-12-11 09:20');
      const incident: Incident = origin ? { ...rest, origin } : rest;
      expect(affectedRuns([stop], incident, env, vn('2026-12-11 09:30'))).toEqual([{ trainCode: 'SE3', serviceDate: DATE }]);
      expect(affectedRuns([], incident, env, vn('2026-12-11 09:30'))).toEqual([]);
    }
  });
});

describe('noticesFromFeed with news', () => {
  const updates = [upd('2026-12-11 09:20', 'handling'), upd('2026-12-11 09:40', 'handling'), upd('2026-12-11 11:00', 'reopened'), upd('2026-12-11 12:00', 'normal')];
  const incident = news('2026-12-11 09:20', { updates });
  const feed = updates.map((update, i): FeedItem => ({ id: `u${i}`, at: update.at, kind: 'incident', incident, update }));

  it('tells the runs that face the incident about every stage, normal included', () => {
    const notices = noticesFromFeed(feed, env);
    expect(notices.map((n) => [n.id, n.stage])).toEqual([
      ['u0:incident_stage', 'handling'],
      ['u2:incident_stage', 'reopened'],
      ['u3:incident_stage', 'normal'],
    ]);
    for (const n of notices) expect(n.affected).toContainEqual({ trainCode: 'SE3', serviceDate: DATE });
  });

  it('since: gives the same notices as filtering, for every cut', () => {
    const delay: FeedItem = {
      id: 'e1',
      at: vn('2026-12-11 09:20'),
      kind: 'run',
      trainCode: 'SE3',
      serviceDate: DATE,
      event: { kind: 'delay', at: vn('2026-12-11 09:20'), delayMin: 45 },
    };
    const items = [...feed, delay];
    const all = noticesFromFeed(items, env);
    expect(all).toHaveLength(4);
    for (const { at } of items) {
      expect(noticesFromFeed(items, env, at)).toEqual(all.filter((n) => Date.parse(n.at) > at.getTime()));
    }
  });
});
