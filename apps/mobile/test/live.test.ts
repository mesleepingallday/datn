import type { IncidentSummaryDto, NoticeDto, RunSummaryDto } from '@vr/core';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { ApiError, createApi } from '../src/lib/api';
import { addFollow, findFollow, parseFollows, pruneFollows, removeFollow, serializeFollows, type Follow } from '../src/lib/follows';
import {
  capitalize,
  delayText,
  minutesBetween,
  newsSource,
  placeLabel,
  runPlace,
  sectionLabel,
  statusLabel,
  statusTone,
  unaskedDate,
  vnDayMonth,
  vnStamp,
  vnTime,
} from '../src/lib/live-format';
import { nextBackoffMs, streamLive, type LiveStreamEvent } from '../src/lib/live-stream';
import { incidentsGeoJson, trackGeoJson, trainsGeoJson } from '../src/lib/maplibre-style';
import { createI18n } from '../src/lib/i18n';
import { alertData, alertFor, alertFromData, alertHref } from '../src/lib/notify';

const base = 'http://x:3000';
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('live api', () => {
  it('builds urls', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: RequestInfo | URL) => {
      urls.push(String(u));
      return json(200, {});
    }) as typeof fetch;
    const api = createApi(base, fetchImpl);
    await api.clock();
    await api.live();
    await api.trainRuns('SE 3');
    await api.trainLive('SE3');
    await api.trainLive('SE3', '2026-12-10');
    await api.incidents();
    await api.incidents(true);
    await api.incident('a/b');
    await api.notices('2026-12-10T00:00:00.000Z');
    expect(urls).toEqual([
      `${base}/clock`,
      `${base}/live`,
      `${base}/trains/SE%203/runs`,
      `${base}/trains/SE3/live`,
      `${base}/trains/SE3/live?date=2026-12-10`,
      `${base}/incidents`,
      `${base}/incidents?active=1`,
      `${base}/incidents/a%2Fb`,
      `${base}/notices?since=2026-12-10T00%3A00%3A00.000Z`,
    ]);
  });

  it('maps errors and exposes track', async () => {
    const err = await createApi(base, (async () =>
      json(404, { error: { code: 'RUN_NOT_FOUND', message: 'x' } })) as typeof fetch)
      .trainLive('SE3')
      .catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('RUN_NOT_FOUND');
    const api = createApi(base, (async () => json(200, { line: [{ code: 'A' }], track: [[1, 2]] })) as typeof fetch);
    await expect(api.network()).resolves.toMatchObject({ line: [{ code: 'A' }], track: [[1, 2]] });
  });
});

const enc = new TextEncoder();
function sse(chunks: string[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(stream, { status });
}
async function collect(it: AsyncIterable<LiveStreamEvent>) {
  const out: LiveStreamEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

function notice(over: Partial<NoticeDto> = {}): NoticeDto {
  return {
    id: 'n1',
    at: '2026-12-11T03:00:00.000Z',
    kind: 'delay',
    trainCode: 'SE3',
    serviceDate: '2026-12-10',
    incidentId: null,
    stage: null,
    delayMin: 25,
    affected: [{ trainCode: 'SE3', serviceDate: '2026-12-10' }],
    titleVi: 'SE3 chậm',
    titleEn: 'SE3 late',
    bodyVi: 'Chậm 25 phút.',
    bodyEn: '25 min late.',
    expected: [
      { stationCode: 'DNA', expectedAt: '2026-12-11T05:30:00.000Z', expectedArriveAt: '2026-12-11T05:30:00.000Z', here: false },
      { stationCode: 'HUE', expectedAt: null, expectedArriveAt: null, here: false },
    ],
    ...over,
  };
}

describe('streamLive', () => {
  it('yields notices and heartbeats, ignoring junk, then completes', async () => {
    const n = notice();
    let req: { url: string; init?: RequestInit } | undefined;
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
      req = { url: String(url), init };
      return sse([
        `event: notice\ndata: ${JSON.stringify(n).slice(0, 20)}`,
        `${JSON.stringify(n).slice(20)}\n\nevent: heartbeat\ndata: {"now":"t"}\n\n`,
        'event: weird\ndata: {}\n\nevent: notice\ndata: {oops\n\n',
      ]);
    }) as typeof fetch;
    const out = await collect(streamLive(`${base}/`, { fetchImpl }));
    expect(out).toEqual([
      { type: 'notice', notice: n },
      { type: 'heartbeat', now: 't' },
    ]);
    expect(req?.url).toBe(`${base}/live/stream`);
    expect(new Headers(req?.init?.headers).get('accept')).toBe('text/event-stream');
  });

  it('passes on clock events and heartbeat speed + epoch', async () => {
    const clock = { now: '2026-12-11T05:00:00.000Z', demo: true, speed: 60, epoch: 'e1' };
    const fetchImpl = (async () =>
      sse([
        `event: clock\ndata: ${JSON.stringify(clock)}\n\n`,
        'event: heartbeat\ndata: {"now":"t","speed":60,"epoch":"e1"}\n\n',
        'event: clock\ndata: {"now":"t"}\n\n',
      ])) as typeof fetch;
    expect(await collect(streamLive(base, { fetchImpl }))).toEqual([
      { type: 'clock', clock },
      { type: 'heartbeat', now: 't', speed: 60, epoch: 'e1' },
    ]);
  });

  it('throws ApiError for non-2xx and network failure', async () => {
    const bad = (async () => json(503, { error: { code: 'UNAVAILABLE', message: 'm' } })) as typeof fetch;
    await expect(collect(streamLive(base, { fetchImpl: bad }))).rejects.toMatchObject({ status: 503, code: 'UNAVAILABLE' });
    const down = (async () => {
      throw new TypeError('x');
    }) as typeof fetch;
    await expect(collect(streamLive(base, { fetchImpl: down }))).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('backs off 1s, 2s, 5s, then 10s', () => {
    expect([0, 1, 2, 3, 9].map(nextBackoffMs)).toEqual([1000, 2000, 5000, 10000, 10000]);
  });
});

describe('follows', () => {
  const f = (code: string, date: string, extra: Partial<Follow> = {}): Follow => ({
    trainCode: code,
    serviceDate: date,
    addedAt: 'a',
    ...extra,
  });
  it('adds, replaces, finds, removes', () => {
    let l = addFollow([], f('SE3', '2026-12-10'));
    l = addFollow(l, f('SE1', '2026-12-10'));
    l = addFollow(l, f('SE3', '2026-12-10', { toCode: 'DNA' }));
    expect(l.map((x) => x.trainCode)).toEqual(['SE3', 'SE1']);
    expect(findFollow(l, 'SE3', '2026-12-10')?.toCode).toBe('DNA');
    expect(removeFollow(l, 'SE3', '2026-12-10').map((x) => x.trainCode)).toEqual(['SE1']);
  });
  it('prunes runs more than 3 days old', () => {
    const l = [f('A', '2026-12-07'), f('B', '2026-12-06'), f('C', '2026-12-12')];
    expect(pruneFollows(l, '2026-12-10').map((x) => x.trainCode)).toEqual(['A', 'C']);
  });
  it('round-trips and survives garbage', () => {
    const l = [f('SE3', '2026-12-10', { fromCode: 'HNO', toCode: 'DNA' })];
    expect(parseFollows(serializeFollows(l))).toEqual(l);
    expect(parseFollows(null)).toEqual([]);
    expect(parseFollows('{bad')).toEqual([]);
    expect(parseFollows('{}')).toEqual([]);
    expect(parseFollows(JSON.stringify([1, null, { trainCode: 'X' }, { trainCode: 'X', serviceDate: 'nope', addedAt: 'a' }, l[0]]))).toEqual(l);
  });
});

describe('alertFor', () => {
  const now = new Date('2026-12-11T03:05:00.000Z');
  const follows: Follow[] = [{ trainCode: 'SE3', serviceDate: '2026-12-10', toCode: 'DNA', addedAt: 'a' }];
  const vi = createI18n('vi');
  const en = createI18n('en');
  const tVi = (k: string, p: Record<string, string>) => vi.t(k, p);
  const tEn = (k: string, p: Record<string, string>) => en.t(k, p);
  const opts = { lang: 'vi' as const, t: tVi, seen: new Set<string>(), now, stationName: (c: string) => (c === 'DNA' ? 'Đà Nẵng' : c) };

  it('alerts with the destination estimate', () => {
    const a = alertFor(notice(), follows, opts);
    expect(a).toMatchObject({ id: 'n1', runKey: 'SE3@2026-12-10', title: 'SE3 chậm', trainCode: 'SE3' });
    expect(a?.body).toBe('Chậm 25 phút. Đến Đà Nẵng dự kiến 12:30');
    expect(alertFor(notice(), follows, { ...opts, lang: 'en' as const, t: tEn })?.body).toBe('25 min late. Expected at Đà Nẵng 12:30');
  });
  it('handles unknown estimate and no toCode', () => {
    const hue = [{ ...follows[0]!, toCode: 'HUE' }];
    expect(alertFor(notice(), hue, opts)?.body).toBe('Chậm 25 phút. Đến HUE chưa xác định');
    expect(alertFor(notice(), hue, { ...opts, lang: 'en' as const, t: tEn })?.body).toBe('25 min late. Arrival at HUE not yet known');
    expect(alertFor(notice(), [{ ...follows[0]!, toCode: undefined }], opts)?.body).toBe('Chậm 25 phút.');
  });
  it('tells the arrival, not the departure, and says when the train is there', () => {
    const at = (over: Partial<NoticeDto['expected'][number]>) =>
      notice({
        expected: [{ stationCode: 'DNA', expectedAt: '2026-12-11T06:38:00.000Z', expectedArriveAt: '2026-12-11T05:44:00.000Z', here: false, ...over }],
      });
    expect(alertFor(at({}), follows, opts)?.body).toBe('Chậm 25 phút. Đến Đà Nẵng dự kiến 12:44');
    expect(alertFor(at({ here: true }), follows, opts)?.body).toBe('Chậm 25 phút. Tàu đang ở ga Đà Nẵng');
    expect(alertFor(at({ here: true }), follows, { ...opts, lang: 'en' as const, t: tEn })?.body).toBe('25 min late. The train is at Đà Nẵng');
    // An older API sends one time only.
    expect(alertFor(at({ expectedArriveAt: undefined, here: undefined }), follows, opts)?.body).toBe('Chậm 25 phút. Đến Đà Nẵng dự kiến 13:38');
  });
  it('ignores seen, stale, and unfollowed notices', () => {
    expect(alertFor(notice(), follows, { ...opts, seen: new Set(['n1']) })).toBeNull();
    expect(alertFor(notice({ at: '2026-12-11T02:50:00.000Z' }), follows, opts)).toBeNull();
    expect(alertFor(notice({ at: '2026-12-11T02:50:00.000Z' }), follows, { ...opts, maxAgeMin: 30 })).not.toBeNull();
    expect(alertFor(notice({ affected: [{ trainCode: 'SE1', serviceDate: '2026-12-10' }] }), follows, opts)).toBeNull();
  });
  it('uses the first followed run in follow order', () => {
    const two: Follow[] = [
      { trainCode: 'SE1', serviceDate: '2026-12-10', addedAt: 'a' },
      follows[0]!,
    ];
    const n = notice({ affected: [follows[0]!, two[0]!].map((x) => ({ trainCode: x.trainCode, serviceDate: x.serviceDate })) });
    expect(alertFor(n, two, opts)?.trainCode).toBe('SE1');
  });
  it('links to the run and round-trips through notification data', () => {
    const a = alertFor(notice(), follows, opts)!;
    expect(alertHref(a)).toBe('/train/SE3?service=2026-12-10');
    expect(alertFromData(alertData(a))).toEqual({ trainCode: 'SE3', serviceDate: '2026-12-10' });
    const hd = { trainCode: 'HĐ1', serviceDate: '2026-12-10' };
    expect(alertFromData(alertData(hd))).toEqual(hd);
    expect(alertFromData({ trainCode: 'SE3', serviceDate: 'nope' })).toBeNull();
    expect(alertFromData(undefined)).toBeNull();
    expect(alertFromData({ trainCode: 'x/../y', serviceDate: '2026-12-10' })).toBeNull();
  });
});

describe('live-format', () => {
  it('tones, delay, times', () => {
    expect(['on_time', 'delayed', 'stopped', 'not_started', 'arrived'].map((s) => statusTone(s as never))).toEqual([
      'muted',
      'warn',
      'danger',
      'muted',
      'muted',
    ]);
    expect(delayText(25)).toBe("+25'");
    expect(delayText(0)).toBe('');
    const t = ((k: string, o?: { count: number }) => (o ? `${k}:${o.count}` : k)) as unknown as TFunction;
    expect(statusLabel(t, 'delayed', 0.2)).toBe('live.status.delayed:1');
    expect(statusLabel(t, 'delayed', 24.6)).toBe('live.status.delayed:25');
    expect(statusLabel(t, 'on_time', 0)).toBe('live.scheduled');
    expect(vnTime('2026-12-11T17:05:00.000Z')).toBe('00:05');
    expect(vnTime('2026-12-11T03:52:00.000Z')).toBe('10:52');
    expect(vnDayMonth('2026-12-10')).toBe('10/12');
    expect(minutesBetween('2026-12-11T03:00:00.000Z', '2026-12-11T03:25:30.000Z')).toBe(26);
  });
});

describe('data basis', () => {
  const t = ((k: string) => k) as unknown as TFunction;
  it('calls an on_time run scheduled and keeps it grey until somebody reported on it', () => {
    expect(statusLabel(t, 'on_time', 0, 'timetable')).toBe('live.scheduled');
    expect(statusTone('on_time', 'timetable')).toBe('muted');
    expect(statusLabel(t, 'on_time', 0, 'reported')).toBe('live.status.on_time');
    expect(statusTone('on_time', 'reported')).toBe('ok');
  });
  it('treats a missing basis (old server or cache) as the timetable', () => {
    expect(statusLabel(t, 'on_time', 0, undefined)).toBe('live.scheduled');
    expect(statusTone('on_time', undefined)).toBe('muted');
  });
});

describe('news formatting', () => {
  const t = ((k: string, o?: { name: string; time?: string }) => `${k}|${o?.name}|${o?.time ?? ''}`) as unknown as TFunction;
  const source = { name: 'VnExpress', url: 'https://vnexpress.net/a', publishedAt: '2026-12-21T18:30:00.000Z' };
  it('stamps an instant with the Vietnam time and day', () => {
    expect(vnStamp('2026-12-21T18:30:00.000Z')).toBe('01:30, 22/12');
    expect(vnStamp('nope')).toBe('');
  });
  it('shows day and time, only the day, or only the name', () => {
    expect(newsSource(t, source)).toEqual({ label: 'incident.source|VnExpress|01:30, 22/12', url: source.url });
    expect(newsSource(t, { ...source, dateOnly: true })!.label).toBe('incident.source|VnExpress|22/12');
    expect(newsSource(t, { ...source, publishedAt: null })!.label).toBe('incident.sourceNoTime|VnExpress|');
  });
  it('links only https and is nothing without a source', () => {
    expect(newsSource(t, { ...source, url: 'http://vnexpress.net/a' })!.url).toBeNull();
    expect(newsSource(t, { ...source, url: 'javascript:alert(1)' })!.url).toBeNull();
    expect(newsSource(t, null)).toBeNull();
    expect(newsSource(t, undefined)).toBeNull();
  });
  it('labels a section by both ends, in line order, and a point by its km', () => {
    expect(sectionLabel(765.2, 780)).toBe('Km 765+200 – Km 780+000');
    expect(sectionLabel(780, 765.2)).toBe('Km 765+200 – Km 780+000');
    expect(sectionLabel(765.2, null)).toBe('Km 765+200');
    expect(sectionLabel(765.2, undefined)).toBe('Km 765+200');
  });
});

describe('unaskedDate', () => {
  it('is the date of a run picked by default on another day', () => {
    expect(unaskedDate('2026-12-28', undefined, '2026-12-23')).toBe('28/12');
    expect(unaskedDate('2026-12-22', undefined, '2026-12-23')).toBe('22/12');
  });
  it('is nothing for today, or for a date the page already shows', () => {
    expect(unaskedDate('2026-12-23', undefined, '2026-12-23')).toBeNull();
    expect(unaskedDate('2026-12-28', '2026-12-28', '2026-12-23')).toBeNull();
  });
});

describe('runPlace', () => {
  const run = (over: Partial<RunSummaryDto>) =>
    ({ kmLabel: null, prev: { code: 'MMA', km: 10 }, next: { code: 'SKI', km: 62 }, atStationCode: null, ...over }) as RunSummaryDto;
  const names: Record<string, string> = { MMA: 'Bình Thuận', SKI: 'Suối Kiết' };
  const nameOf = (c: string) => names[c] ?? c;
  const text = (over: Partial<RunSummaryDto>, lang: 'vi' | 'en' = 'vi') => {
    const place = runPlace(run(over));
    return place && placeLabel(createI18n(lang).t, place, nameOf);
  };

  it('is the km marker where the line has them', () => {
    expect(text({ kmLabel: 'Km 765+200' })).toBe('Km 765+200');
  });
  it('is the section on a line without markers', () => {
    expect(text({})).toBe('giữa Bình Thuận và Suối Kiết');
    expect(text({}, 'en')).toBe('between Bình Thuận and Suối Kiết');
  });
  it('is the station when the train stands at one', () => {
    expect(text({ atStationCode: 'MMA' })).toBe('tại ga Bình Thuận');
    expect(text({ next: null })).toBe('tại ga Bình Thuận');
  });
  it('is nothing when the train cannot be placed', () => {
    expect(text({ prev: null })).toBeNull();
  });
  it('starts a heading with a capital', () => {
    expect(capitalize('giữa Bình Thuận và Suối Kiết')).toBe('Giữa Bình Thuận và Suối Kiết');
    expect(capitalize('')).toBe('');
  });
});

describe('live geojson', () => {
  const run = { trainCode: 'SE3', serviceDate: '2026-12-10', status: 'delayed', lat: 16, lng: 108 } as RunSummaryDto;
  it('builds track, trains, incidents', () => {
    expect(trackGeoJson([[1, 2], [3, 4]]).geometry).toEqual({ type: 'LineString', coordinates: [[1, 2], [3, 4]] });
    const t = trainsGeoJson([run], 'SE3@2026-12-10').features[0]!;
    expect(t.geometry.coordinates).toEqual([108, 16]);
    expect(t.properties).toEqual({ key: 'SE3@2026-12-10', code: 'SE3', status: 'delayed', tone: 'warn', selected: true });
    expect(trainsGeoJson([run], null).features[0]!.properties.selected).toBe(false);
    const quiet = { ...run, status: 'on_time' } as RunSummaryDto;
    expect(trainsGeoJson([quiet], null).features[0]!.properties.tone).toBe('muted');
    expect(trainsGeoJson([{ ...quiet, basis: 'reported' }], null).features[0]!.properties.tone).toBe('ok');
    const inc = { id: 'i1', kind: 'flooding', stage: 'handling', lat: 15, lng: 107 } as IncidentSummaryDto;
    expect(incidentsGeoJson([inc], 'i1').features[0]).toMatchObject({
      properties: { id: 'i1', selected: true },
      geometry: { coordinates: [107, 15] },
    });
  });
});
