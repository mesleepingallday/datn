import { describe, expect, it } from 'vitest';
import { kmLabel, noticesFromFeed, runsStoppedBy, type FeedEnv, type FeedItem, type Incident, type IncidentUpdate, type Train } from '../src/index';
import { liveLine, liveSE3, liveSE4, vn } from './fixtures';

const DATE = '2026-12-10';
const trains = new Map<string, Train>([
  ['SE3', liveSE3],
  ['SE4', liveSE4],
]);
const env = { trains, lineOf: () => liveLine };

const upd = (at: string, stage: IncidentUpdate['stage'], clear: string | null = null): IncidentUpdate => ({
  at: vn(at),
  stage,
  messageVi: '',
  messageEn: '',
  expectedClearAt: clear === null ? null : vn(clear),
});
const updates = [
  upd('2026-12-11 09:00', 'announced'),
  upd('2026-12-11 09:10', 'handling', '2026-12-11 10:30'),
  upd('2026-12-11 09:30', 'handling', '2026-12-11 10:50'),
  upd('2026-12-11 10:05', 'reopened'),
];
/** The incident as a DB read returns it: every visible update, not only those so far. */
const incident: Incident = {
  id: 'inc-1',
  kind: 'fallen_tree',
  km: 765.2,
  kmEnd: null,
  titleVi: 'Cây đổ',
  titleEn: 'Fallen tree',
  placeVi: 'đèo Hải Vân',
  placeEn: 'Hải Vân pass',
  announcedAt: vn('2026-12-11 09:00'),
  updates,
};
const u = (id: string, i: number): FeedItem => ({ id, at: updates[i]!.at, kind: 'incident', incident, update: updates[i]! });
const run = (id: string, at: string, event: Record<string, unknown>): FeedItem => ({
  id,
  at: vn(at),
  kind: 'run',
  trainCode: 'SE3',
  serviceDate: DATE,
  event: { ...event, at: vn(at) } as never,
});

// Shuffled on purpose: the driver sorts with compareFeedItems (incident before run at one instant).
const feed: FeedItem[] = [
  run('e3', '2026-12-11 10:10', { kind: 'resume' }),
  run('e2', '2026-12-11 09:00', { kind: 'stop', incidentId: 'inc-1', expectedResumeAt: null }),
  u('u1', 0),
  run('e1', '2026-12-11 08:00', { kind: 'delay', delayMin: 10 }),
  u('u2', 1),
  u('u3', 2),
  u('u4', 3),
];

describe('noticesFromFeed', () => {
  it('gives the scripted feed its notices in feed order with stable ids', () => {
    const notices = noticesFromFeed(feed, env);
    expect(notices.map((n) => [n.id, n.kind])).toEqual([
      ['e1:delay:SE3@2026-12-10', 'delay'],
      ['u1:incident_stage', 'incident_stage'],
      ['e2:stopped:SE3@2026-12-10', 'stopped'],
      ['u2:incident_stage', 'incident_stage'],
      ['u3:resume_estimate:SE3@2026-12-10', 'resume_estimate'],
      ['u4:incident_stage', 'incident_stage'],
      ['e3:resumed:SE3@2026-12-10', 'resumed'],
    ]);
    expect(noticesFromFeed([...feed].reverse(), env)).toEqual(notices);
  });

  it('uses the incident as known at each item, not its later updates', () => {
    const notices = noticesFromFeed(feed, env);
    // At the stop the clear estimate of 09:10 is not known yet.
    expect(notices[2]?.bodyVi).toContain('Chưa có giờ chạy lại.');
    expect(notices[2]?.stage).toBe('announced');
    expect(notices[4]?.titleVi).toBe('SE3 dự kiến chạy lại lúc 10:50');
    expect(notices[5]?.affected).toEqual([{ trainCode: 'SE3', serviceDate: DATE }]);
  });

  it('gives no run notices for unknown trains', () => {
    expect(noticesFromFeed([{ ...(feed[3] as FeedItem), trainCode: 'ZZ9' } as FeedItem], env)).toEqual([]);
  });

  it('puts each run on the line of its train, without a km where the line has no markers', () => {
    // Quy Nhơn trains: km from Quy Nhơn, so Nha Trang is not at its North–South km.
    const at = (code: string, km: number) => ({ ...liveLine.find((s) => s.code === code)!, km });
    const quyNhon = [{ ...at('DTR', 0), code: 'QNH', nameVi: 'Quy Nhơn', nameEn: 'Quy Nhon' }, at('NTR', 229), at('SGO', 640)];
    const SE29: Train = {
      ...liveSE3,
      code: 'SE29',
      lineId: 'QN',
      stops: [
        { stationCode: 'QNH', seq: 1, dayOffset: 0, arrMin: null, depMin: 19 * 60, km: 0 },
        { stationCode: 'SGO', seq: 2, dayOffset: 1, arrMin: 7 * 60, depMin: null, km: 640 },
      ],
    };
    const both: FeedEnv = {
      trains: new Map([...trains, ['SE29', SE29]]),
      lineOf: (t) => (t.lineId === 'QN' ? quyNhon : liveLine),
      kmText: (s) => (s.trainCode === 'SE29' ? null : kmLabel(s.km)),
    };
    const stopped = { kind: 'stop', incidentId: null, expectedResumeAt: null };
    const notices = noticesFromFeed(
      [
        { ...run('e1', '2026-12-10 20:00', stopped), trainCode: 'SE29' } as FeedItem,
        run('e2', '2026-12-11 09:00', stopped),
      ],
      both,
    );
    expect(notices.map((n) => [n.titleVi, n.bodyVi, n.titleEn, n.bodyEn])).toEqual([
      ['SE29 đang dừng giữa Quy Nhơn và Nha Trang', 'Chưa có giờ chạy lại.', 'SE29 stopped between Quy Nhon and Nha Trang', 'No restart time yet.'],
      [
        'SE3 đang dừng giữa Huế và Đà Nẵng',
        'Tàu dừng tại Km 739+500. Chưa có giờ chạy lại.',
        'SE3 stopped between Hue and Da Nang',
        'Stopped at Km 739+500. No restart time yet.',
      ],
    ]);
  });

  it('runsStoppedBy lists each run once, known trains only', () => {
    const other = { ...(feed[1] as FeedItem), id: 'e9', trainCode: 'ZZ9' } as FeedItem;
    expect(runsStoppedBy([...feed, feed[1] as FeedItem, other], 'inc-1', trains)).toEqual([{ trainCode: 'SE3', serviceDate: DATE }]);
  });
});
