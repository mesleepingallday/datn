import { describe, expect, it } from 'vitest';
import {
  buildNotices,
  compareFeedItems,
  runState,
  type FeedItem,
  type Incident,
  type IncidentStage,
  type IncidentUpdate,
  type NoticeContext,
  type NoticeDto,
  type RunEvent,
  type Train,
} from '../src/index';
import { liveLine, liveSE3, liveSE4, vn } from './fixtures';

// liveSE3 on 10 Dec: … HUE 11/12 08:00 · DNA 10:00 · NTR 20:00 · SGO 12/12 05:00.
// liveSE4 on 10 Dec: … NTR 11/12 03:00 · DNA 09:30 · HUE 11:30 …
const DATE = '2026-12-10';
const trains = new Map<string, Train>([
  ['SE3', liveSE3],
  ['SE4', liveSE4],
  // SE3 with a published arrival: it stands at Đà Nẵng from 09:20 to 10:00.
  ['SE24', { ...liveSE3, code: 'SE24', stops: liveSE3.stops.map((s) => (s.stationCode === 'DNA' ? { ...s, arrMin: 560 } : s)) }],
]);

const report = (id: string, trainCode: string, event: RunEvent): FeedItem => ({
  id,
  at: event.at,
  kind: 'run',
  trainCode,
  serviceDate: DATE,
  event,
});
const delay = (id: string, trainCode: string, at: string, delayMin: number) =>
  report(id, trainCode, { kind: 'delay', at: vn(at), delayMin });
const stop = (id: string, trainCode: string, at: string, incidentId: string | null = null, resumeAt: string | null = null) =>
  report(id, trainCode, {
    kind: 'stop',
    at: vn(at),
    incidentId,
    expectedResumeAt: resumeAt === null ? null : vn(resumeAt),
  });
const resume = (id: string, trainCode: string, at: string) => report(id, trainCode, { kind: 'resume', at: vn(at) });

const HAI_VAN: Omit<Incident, 'updates'> = {
  id: 'inc-1',
  kind: 'fallen_tree',
  km: 765.2,
  kmEnd: null,
  titleVi: 'Cây đổ chắn đường',
  titleEn: 'Fallen tree blocking the line',
  placeVi: 'đèo Hải Vân',
  placeEn: 'Hải Vân pass',
  announcedAt: vn('2026-12-11 09:00'),
};

/** Feed items for Hải Vân updates; each carries the incident with its updates so far. */
function haiVan(updates: { id: string; at: string; stage: IncidentStage; vi?: string; en?: string; clear?: string }[]): FeedItem[] {
  const sofar: IncidentUpdate[] = [];
  return updates.map((u) => {
    const update: IncidentUpdate = {
      at: vn(u.at),
      stage: u.stage,
      messageVi: u.vi ?? '',
      messageEn: u.en ?? '',
      expectedClearAt: u.clear === undefined ? null : vn(u.clear),
    };
    sofar.push(update);
    return { id: u.id, at: update.at, kind: 'incident', incident: { ...HAI_VAN, updates: [...sofar] }, update };
  });
}

/** The context the API gives for `feed[index]`: state from the engine, runs stopped by an incident. */
function contextFor(feed: FeedItem[], index: number): NoticeContext {
  const history = feed.slice(0, index + 1);
  const item = history[index] as FeedItem;
  const incidents = new Map<string, Incident>();
  const reports: Extract<FeedItem, { kind: 'run' }>[] = [];
  for (const h of history) {
    if (h.kind === 'incident') incidents.set(h.incident.id, h.incident);
    else reports.push(h);
  }
  return {
    history,
    runAfter(trainCode, serviceDate) {
      const train = trains.get(trainCode);
      if (!train) return null;
      const events = reports.filter((h) => h.trainCode === trainCode && h.serviceDate === serviceDate).map((h) => h.event);
      return runState({ train, serviceDate, line: liveLine, events, incidents }, item.at);
    },
    affectedBy(incidentId) {
      const runs = new Map<string, { trainCode: string; serviceDate: string }>();
      for (const h of reports) {
        if (h.event.kind === 'stop' && h.event.incidentId === incidentId) {
          runs.set(`${h.trainCode}@${h.serviceDate}`, { trainCode: h.trainCode, serviceDate: h.serviceDate });
        }
      }
      return [...runs.values()];
    },
    stationName(code, lang) {
      const s = liveLine.find((x) => x.code === code);
      return s ? (lang === 'vi' ? s.nameVi : s.nameEn) : code;
    },
  };
}

/** The notices of each feed item, in feed order. */
const noticesOf = (feed: FeedItem[]): NoticeDto[][] => feed.map((item, i) => buildNotices(item, contextFor(feed, i)));
const kinds = (feed: FeedItem[]) => noticesOf(feed).map((list) => list.map((n) => n.kind));
const se3 = { trainCode: 'SE3', serviceDate: DATE };
const se4 = { trainCode: 'SE4', serviceDate: DATE };

describe('buildNotices: run reports', () => {
  it('tells a stop with its incident and place, and the resume with the delay and next stop', () => {
    const feed = [
      ...haiVan([{ id: 'u1', at: '2026-12-11 09:00', stage: 'announced' }]),
      stop('e1', 'SE3', '2026-12-11 09:00', 'inc-1'),
      resume('e2', 'SE3', '2026-12-11 09:38'),
    ];
    const [, stopped, resumed] = noticesOf(feed);
    expect(stopped).toEqual([
      {
        id: 'e1:stopped:SE3@2026-12-10',
        at: '2026-12-11T02:00:00.000Z',
        kind: 'stopped',
        trainCode: 'SE3',
        serviceDate: DATE,
        incidentId: 'inc-1',
        stage: 'announced',
        delayMin: 0,
        affected: [se3],
        titleVi: 'SE3 đang dừng giữa Huế và Đà Nẵng',
        titleEn: 'SE3 stopped between Hue and Da Nang',
        bodyVi: 'Cây đổ chắn đường tại Km 765+200 (đèo Hải Vân). Chưa có giờ chạy lại.',
        bodyEn: 'Fallen tree blocking the line at Km 765+200 (Hải Vân pass). No restart time yet.',
        expected: [
          { stationCode: 'DNA', expectedAt: null, expectedArriveAt: null, here: false },
          { stationCode: 'NTR', expectedAt: null, expectedArriveAt: null, here: false },
          { stationCode: 'SGO', expectedAt: null, expectedArriveAt: null, here: false },
        ],
      },
    ]);
    expect(resumed).toEqual([
      {
        id: 'e2:resumed:SE3@2026-12-10',
        at: '2026-12-11T02:38:00.000Z',
        kind: 'resumed',
        trainCode: 'SE3',
        serviceDate: DATE,
        incidentId: 'inc-1',
        stage: 'announced',
        delayMin: 38,
        affected: [se3],
        titleVi: 'SE3 đã chạy lại',
        titleEn: 'SE3 is moving again',
        bodyVi: 'Chậm 38 phút. Dự kiến đến Đà Nẵng 10:38.',
        bodyEn: '38 min late. Expected at Da Nang 10:38.',
        expected: [
          { stationCode: 'DNA', expectedAt: '2026-12-11T03:38:00.000Z', expectedArriveAt: '2026-12-11T03:38:00.000Z', here: false },
          { stationCode: 'NTR', expectedAt: '2026-12-11T13:38:00.000Z', expectedArriveAt: '2026-12-11T13:38:00.000Z', here: false },
          { stationCode: 'SGO', expectedAt: '2026-12-11T22:38:00.000Z', expectedArriveAt: '2026-12-11T22:38:00.000Z', here: false },
        ],
      },
    ]);
  });

  it('tells the arrival at the next stop where one is published, not the departure', () => {
    const [notices] = noticesOf([delay('e1', 'SE24', '2026-12-11 08:30', 15)]);
    expect(notices?.[0]).toMatchObject({ bodyVi: 'Dự kiến đến Đà Nẵng 09:35.', bodyEn: 'Expected at Da Nang 09:35.' });
    expect(notices?.[0]?.expected[0]).toEqual({
      stationCode: 'DNA',
      expectedAt: '2026-12-11T03:15:00.000Z',
      expectedArriveAt: '2026-12-11T02:35:00.000Z',
      here: false,
    });
  });

  it('marks the stop a held train stands at, with the time it got there', () => {
    const [notices] = noticesOf([stop('e1', 'SE24', '2026-12-11 10:00')]);
    expect(notices?.[0]?.expected.slice(0, 2)).toEqual([
      { stationCode: 'DNA', expectedAt: null, expectedArriveAt: '2026-12-11T02:20:00.000Z', here: true },
      { stationCode: 'NTR', expectedAt: null, expectedArriveAt: null, here: false },
    ]);
  });

  it('gives the resume estimate a stop comes with, and the km when no incident is named', () => {
    const [notices] = noticesOf([stop('e1', 'SE3', '2026-12-11 09:00', null, '2026-12-11 11:45')]);
    expect(notices?.[0]).toMatchObject({
      kind: 'stopped',
      incidentId: null,
      stage: null,
      bodyVi: 'Tàu dừng tại Km 739+500. Dự kiến chạy lại 11:45.',
      bodyEn: 'Stopped at Km 739+500. Expected to restart at 11:45.',
    });
    expect(notices?.[0]?.expected[0]).toMatchObject({ stationCode: 'DNA', expectedAt: '2026-12-11T05:45:00.000Z' });
  });

  it('names a section incident by its km range, leaving out an empty place', () => {
    const update: IncidentUpdate = { at: vn('2026-12-11 08:50'), stage: 'announced', messageVi: '', messageEn: '', expectedClearAt: null };
    const rain: Incident = {
      ...HAI_VAN,
      id: 'inc-2',
      kind: 'heavy_rain',
      km: 700,
      kmEnd: 760.5,
      titleVi: 'Mưa lớn',
      titleEn: 'Heavy rain',
      placeVi: '',
      placeEn: '',
      updates: [update],
    };
    const feed: FeedItem[] = [
      { id: 'u1', at: update.at, kind: 'incident', incident: rain, update },
      stop('e1', 'SE3', '2026-12-11 09:00', 'inc-2'),
    ];
    expect(noticesOf(feed)[1]?.[0]).toMatchObject({
      bodyVi: 'Mưa lớn tại Km 700+000–Km 760+500. Chưa có giờ chạy lại.',
      bodyEn: 'Heavy rain at Km 700+000–Km 760+500. No restart time yet.',
    });
  });

  it('names the station a held train is at', () => {
    const [notices] = noticesOf([stop('e1', 'SE4', '2026-12-11 09:30')]);
    expect(notices?.[0]).toMatchObject({ titleVi: 'SE4 đang dừng tại Đà Nẵng', titleEn: 'SE4 stopped at Da Nang' });
  });

  it('tells a delay only once it moved 10 min from the last delay told (3 → 8 → 12 → 25)', () => {
    const feed = [
      delay('d1', 'SE3', '2026-12-11 08:30', 3),
      delay('d2', 'SE3', '2026-12-11 08:40', 8),
      delay('d3', 'SE3', '2026-12-11 08:50', 12),
      delay('d4', 'SE3', '2026-12-11 09:00', 25),
    ];
    const notices = noticesOf(feed);
    expect(notices.map((list) => list.map((n) => n.id))).toEqual([
      [],
      [],
      ['d3:delay:SE3@2026-12-10'],
      ['d4:delay:SE3@2026-12-10'],
    ]);
    expect(notices[2]?.[0]).toMatchObject({
      delayMin: 12,
      titleVi: 'SE3 chậm 12 phút',
      titleEn: 'SE3 running 12 min late',
      bodyVi: 'Dự kiến đến Đà Nẵng 10:12.',
      bodyEn: 'Expected at Da Nang 10:12.',
    });
    expect(notices[3]?.[0]).toMatchObject({ delayMin: 25, titleVi: 'SE3 chậm 25 phút' });
  });

  it('tells a delay coming down, and the run back on time', () => {
    const feed = [
      delay('d1', 'SE3', '2026-12-11 08:30', 25),
      delay('d2', 'SE3', '2026-12-11 08:40', 14),
      delay('d3', 'SE3', '2026-12-11 08:50', 0),
    ];
    const notices = noticesOf(feed);
    expect(notices.map((list) => list.map((n) => n.titleVi))).toEqual([
      ['SE3 chậm 25 phút'],
      ['SE3 chậm 14 phút'],
      ['SE3 đã chạy đúng giờ'],
    ]);
    expect(notices[2]?.[0]?.titleEn).toBe('SE3 back on time');
  });

  it('measures a delay against the delay a stop or resume notice told (68: 63 is not told, 80 is)', () => {
    const feed = [
      delay('d1', 'SE3', '2026-12-11 07:00', 10),
      stop('e1', 'SE3', '2026-12-11 09:10'),
      resume('e2', 'SE3', '2026-12-11 10:08'),
      delay('d2', 'SE3', '2026-12-11 10:30', 63),
      delay('d3', 'SE3', '2026-12-11 10:45', 80),
    ];
    const notices = noticesOf(feed);
    expect(notices.map((list) => list.map((n) => n.kind))).toEqual([['delay'], ['stopped'], ['resumed'], [], ['delay']]);
    expect(notices[2]?.[0]).toMatchObject({ delayMin: 68, bodyVi: 'Chậm 68 phút. Dự kiến đến Đà Nẵng 11:08.' });
    expect(notices[4]?.[0]).toMatchObject({ titleVi: 'SE3 chậm 80 phút', bodyVi: 'Dự kiến đến Đà Nẵng 11:20.' });
  });

  it('says nothing about reports the run ignores', () => {
    const feed = [
      resume('e0', 'SE3', '2026-12-11 09:00'),
      stop('e1', 'SE3', '2026-12-11 09:10'),
      delay('d1', 'SE3', '2026-12-11 09:20', 30),
    ];
    expect(kinds(feed)).toEqual([[], ['stopped'], []]);
  });

  it('tells a resume estimate from a later stop report once it moves 10 min from the last one told', () => {
    // 10:05 is 5 min from 10:00 (not told); 10:12 is 7 min from 10:05 but 12 from the 10:00 told.
    const feed = [
      stop('e1', 'SE3', '2026-12-11 09:00'),
      stop('e2', 'SE3', '2026-12-11 09:15', null, '2026-12-11 10:00'),
      stop('e3', 'SE3', '2026-12-11 09:20', null, '2026-12-11 10:05'),
      stop('e4', 'SE3', '2026-12-11 09:25', null, '2026-12-11 10:12'),
    ];
    const notices = noticesOf(feed);
    expect(notices.map((list) => list.map((n) => n.kind))).toEqual([['stopped'], ['resume_estimate'], [], ['resume_estimate']]);
    expect(notices[1]?.[0]).toMatchObject({
      id: 'e2:resume_estimate:SE3@2026-12-10',
      titleVi: 'SE3 dự kiến chạy lại lúc 10:00',
      titleEn: 'SE3 expected to restart at 10:00',
      bodyVi: 'Dự kiến đến Đà Nẵng 11:00.',
      bodyEn: 'Expected at Da Nang 11:00.',
    });
    expect(notices[3]?.[0]?.titleVi).toBe('SE3 dự kiến chạy lại lúc 10:12');
  });

  it('gives two runs of one code their own notice ids', () => {
    const heldNextDay: FeedItem = {
      id: 'e2',
      at: vn('2026-12-11 09:05'),
      kind: 'run',
      trainCode: 'SE3',
      serviceDate: '2026-12-11',
      event: { kind: 'stop', at: vn('2026-12-11 09:05'), incidentId: 'inc-1', expectedResumeAt: null },
    };
    const [u1, u2] = haiVan([
      { id: 'u1', at: '2026-12-11 09:00', stage: 'announced' },
      { id: 'u2', at: '2026-12-11 09:10', stage: 'announced', clear: '2026-12-11 10:30' },
    ]);
    const feed = [u1 as FeedItem, stop('e1', 'SE3', '2026-12-11 09:00', 'inc-1'), heldNextDay, u2 as FeedItem];
    const notices = noticesOf(feed)[3] ?? [];
    expect(notices.map((n) => [n.id, n.bodyVi])).toEqual([
      ['u2:resume_estimate:SE3@2026-12-10', 'Dự kiến đến Đà Nẵng 11:30.'],
      ['u2:resume_estimate:SE3@2026-12-11', 'Dự kiến khởi hành 19:00.'],
    ]);
  });
});

describe('buildNotices: incident updates', () => {
  const updates = haiVan([
    { id: 'u1', at: '2026-12-11 09:00', stage: 'announced', vi: 'Cây đổ chắn đường tại Km 765+200.', en: 'A fallen tree blocks the line at Km 765+200.' },
    { id: 'u2', at: '2026-12-11 09:10', stage: 'handling', vi: 'Đang cưa và dọn cây.', en: 'Crews are clearing the tree.', clear: '2026-12-11 10:30' },
    { id: 'u3', at: '2026-12-11 09:20', stage: 'handling', vi: 'Đã dọn được một nửa.', en: 'Half cleared.', clear: '2026-12-11 10:35' },
    { id: 'u4', at: '2026-12-11 09:25', stage: 'handling', clear: '2026-12-11 10:45' },
    { id: 'u5', at: '2026-12-11 09:40', stage: 'handling', clear: '2026-12-11 11:00' },
    { id: 'u6', at: '2026-12-11 10:05', stage: 'reopened', vi: 'Cây đã được dọn, tàu qua với tốc độ hạn chế.', en: 'The tree is cleared; trains pass at reduced speed.' },
  ]);
  const update = (id: string) => updates.find((u) => u.id === id) as FeedItem;
  const scenario: FeedItem[] = [
    update('u1'),
    stop('e1', 'SE3', '2026-12-11 09:00', 'inc-1'),
    update('u2'),
    update('u3'),
    update('u4'),
    stop('e2', 'SE4', '2026-12-11 09:30', 'inc-1'), // held at Đà Nẵng, due out at 09:30
    update('u5'),
    update('u6'),
  ];
  const all = noticesOf(scenario);
  const byItem = new Map(scenario.map((item, i) => [item.id, all[i] ?? []]));

  it('tells each stage change once, with the new clear time when one is given', () => {
    expect(byItem.get('u1')).toEqual([
      {
        id: 'u1:incident_stage',
        at: '2026-12-11T02:00:00.000Z',
        kind: 'incident_stage',
        trainCode: null,
        serviceDate: null,
        incidentId: 'inc-1',
        stage: 'announced',
        delayMin: null,
        affected: [],
        titleVi: 'Cây đổ chắn đường',
        titleEn: 'Fallen tree blocking the line',
        bodyVi: 'Đã ghi nhận: Cây đổ chắn đường tại Km 765+200.',
        bodyEn: 'Announced: A fallen tree blocks the line at Km 765+200.',
        expected: [],
      },
    ]);
    expect(byItem.get('u2')).toEqual([
      expect.objectContaining({
        id: 'u2:incident_stage',
        stage: 'handling',
        affected: [se3],
        bodyVi: 'Đang khắc phục: Đang cưa và dọn cây. Dự kiến thông tuyến 10:30.',
        bodyEn: 'Being handled: Crews are clearing the tree. Line expected to reopen at 10:30.',
      }),
    ]);
    expect(byItem.get('u6')).toEqual([
      expect.objectContaining({
        kind: 'incident_stage',
        stage: 'reopened',
        affected: [se3, se4],
        bodyVi: 'Đã thông tuyến: Cây đã được dọn, tàu qua với tốc độ hạn chế.',
      }),
    ]);
  });

  it('tells each stopped run a clear-time revision of 10 min or more, not one of 5', () => {
    expect(byItem.get('u3')).toEqual([]);
    expect(byItem.get('u4')).toEqual([
      expect.objectContaining({
        id: 'u4:resume_estimate:SE3@2026-12-10',
        kind: 'resume_estimate',
        trainCode: 'SE3',
        incidentId: 'inc-1',
        stage: 'handling',
        titleVi: 'SE3 dự kiến chạy lại lúc 10:45',
        titleEn: 'SE3 expected to restart at 10:45',
        bodyVi: 'Dự kiến đến Đà Nẵng 11:45.',
      }),
    ]);
    expect(byItem.get('u5')?.map((n) => [n.id, n.titleVi, n.bodyVi])).toEqual([
      ['u5:resume_estimate:SE3@2026-12-10', 'SE3 dự kiến chạy lại lúc 11:00', 'Dự kiến đến Đà Nẵng 12:00.'],
      ['u5:resume_estimate:SE4@2026-12-10', 'SE4 dự kiến chạy lại lúc 11:00', 'Dự kiến đến Huế 13:00.'],
    ]);
  });

  it("tells a run stopped later the incident's current clear time", () => {
    expect(byItem.get('e2')).toEqual([
      expect.objectContaining({
        kind: 'stopped',
        titleVi: 'SE4 đang dừng tại Đà Nẵng',
        bodyVi: 'Cây đổ chắn đường tại Km 765+200 (đèo Hải Vân). Dự kiến chạy lại 10:45.',
      }),
    ]);
  });

  it('builds the same notices with ids from their items when rebuilt', () => {
    const first = noticesOf(scenario);
    expect(noticesOf(scenario)).toEqual(first);
    first.forEach((list, i) => list.forEach((n) => expect(n.id.startsWith(`${scenario[i]?.id}:`)).toBe(true)));
    const ids = first.flat().map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('compareFeedItems', () => {
  it('orders by time, an incident update before a run report at the same instant, else keeps input order', () => {
    const [u1] = haiVan([{ id: 'u1', at: '2026-12-11 09:00', stage: 'announced' }]);
    const items = [
      stop('rB', 'SE3', '2026-12-11 09:00'),
      u1 as FeedItem,
      delay('r0', 'SE3', '2026-12-11 08:00', 5),
      resume('rA', 'SE3', '2026-12-11 09:00'),
    ];
    expect([...items].sort(compareFeedItems).map((i) => i.id)).toEqual(['r0', 'u1', 'rB', 'rA']);
  });
});
