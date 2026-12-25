// News with the whole curated network: it concerns the North–South line only, though the km of an
// incident also exist on the axes of the other lines.
import { fileURLToPath } from 'node:url';
import type { Train } from '@vr/core';
import {
  createDb,
  incidents,
  incidentUpdates,
  migrate,
  newsItems,
  readCurated,
  runEvents,
  seedDataset,
  upsertSource,
  type Db,
} from '@vr/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ScriptedLlm, type ScriptedStep } from '../src/assistant/fake-llm';
import type { LlmClient } from '../src/assistant/llm';
import { DemoClock } from '../src/clock';
import { newsJob } from '../src/ingest/jobs';
import { SOURCES } from '../src/ingest/sources';
import { LiveBus, type BusEvent } from '../src/live/bus';
import { createLiveService } from '../src/live/service';
import { vn } from './live-fixtures';
import { extraction } from './news-fixtures';

const curated = readCurated(fileURLToPath(new URL('../../../data/curated/', import.meta.url)));
if (!curated.ok) throw new Error(curated.errors.join('\n'));
const { data } = curated;
const LINE_OF = new Map([...data.trains, ...data.network.trains].map((t) => [t.code, t.lineId]));

async function networkDb(dataset = data): Promise<Db> {
  const db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, dataset);
  return db;
}

type Run = { trainCode: string; serviceDate: string };
const linesOf = (runs: Run[]) => [...new Set(runs.map((r) => LINE_OF.get(r.trainCode)))].sort();
const keys = (runs: Run[]) => runs.map((r) => `${r.trainCode}@${r.serviceDate}`);

// A Monday: every train of the network runs, and trains of five lines are under way at 10:00.
const NOW = vn('2026-12-28 10:00');

describe('a news incident at a km that other lines have too', () => {
  let db: Db;
  let app: ReturnType<typeof createApp>;
  let now = NOW;
  const get = async (path: string, on = app) => {
    const res = await on.request(path);
    expect(res.status, path).toBe(200);
    return (await res.json()) as any;
  };

  beforeAll(async () => {
    db = await networkDb();
    const text = { titleVi: '', titleEn: '', placeVi: '', placeEn: '' };
    // Km 50, between Hà Nội and Phủ Lý: also on the Lào Cai, Hải Phòng, Đồng Đăng, Thái Nguyên, Phan Thiết and Quy Nhơn axes.
    await db.insert(incidents).values({ ...text, id: 'n', kind: 'landslide', kmM: 50_000, announcedAt: vn('2026-12-28 07:00'), origin: 'news', expiresAt: vn('2026-12-29 07:00') });
    await db.insert(incidentUpdates).values({ id: 'u1', incidentId: 'n', at: vn('2026-12-28 07:00'), stage: 'handling', messageVi: '', messageEn: '' });
    app = createApp(db, { now: () => now });
  }, 60_000);

  it('affects only trains of the North–South line', async () => {
    const { affected, affectedRuns } = await get('/incidents/n');
    expect(linesOf(affected)).toEqual(['BN']);
    expect(keys(affectedRuns)).toEqual(keys(affected));
    expect(keys(affected)).toEqual(expect.arrayContaining(['SE1@2026-12-28', 'SE2@2026-12-28', 'NA1@2026-12-28']));
    expect(keys(affected).filter((k) => k.startsWith('HĐ1@'))).toEqual([]); // Huế – Đà Nẵng does not pass it
  });

  it('is told in a notice about those trains only', async () => {
    const notices = await get('/notices?since=2026-12-27T23:00:00Z');
    expect(notices.map((n: any) => n.kind)).toEqual(['incident_stage']);
    expect(linesOf(notices[0].affected)).toEqual(['BN']);
    expect(keys(notices[0].affected)).toContain('SE1@2026-12-28');
  });

  it('is on the route of no train of another line', async () => {
    const { runs } = await get('/live');
    expect(linesOf(runs)).toEqual(['BN', 'HP', 'LC', 'PT', 'TN']);
    expect(linesOf(runs.filter((r: any) => r.routeIncidentIds.length > 0))).toEqual(['BN']);
    for (const [code, lineId] of LINE_OF) {
      const run = await get(`/trains/${encodeURIComponent(code)}/live`);
      if (lineId !== 'BN') expect([run.routeIncidentIds, run.incidents], code).toEqual([[], []]);
    }
    expect(await get('/trains/SE1/live?date=2026-12-28')).toMatchObject({ routeIncidentIds: ['n'], incidents: [{ id: 'n' }] });
  });

  it('is on the map of another moment only as far as it was known then', async () => {
    const at = async (local: string, on = app) => get(`/live?at=${vn(local).toISOString()}`, on);
    const flagged = (body: any) => body.runs.filter((r: any) => r.routeIncidentIds.length > 0);

    const before = await at('2026-12-28 06:50');
    expect([before.incidents, flagged(before)]).toEqual([[], []]);
    // Expired by then, but that is not known to end it: what is shown is the feed of now.
    const later = await at('2026-12-29 08:00');
    expect(later).toMatchObject({ now: NOW.toISOString(), demo: false, incidents: [{ id: 'n', stale: false }] });
    expect(flagged(later).length).toBeGreaterThan(0);
    expect(linesOf(flagged(later))).toEqual(['BN']);
    expect(later.runs.every((r: any) => r.basis === 'timetable')).toBe(true);

    const demo = createApp(db, { clock: new DemoClock({ anchorReal: NOW, anchorDemo: NOW, speed: 0 }) });
    const scripted = await at('2026-12-28 11:00', demo);
    expect(scripted).toMatchObject({ demo: true, incidents: [] });
    expect(flagged(scripted)).toEqual([]);
  });
});

describe('the news job with the whole network', () => {
  const source = SOURCES.find((s) => s.id === 'tuoitre')!;
  const URL_A = new URL('/tin-tuc/a', source.url).href;
  const step = (name: string, args: object): ScriptedStep => [{ type: 'tool_call', id: '1', name, args: { ...args } }];
  const confirmed = { happened: 'yes', current: 'yes', main_line: 'yes', trains_affected: 'yes', at_place: 'yes', stage_correct: 'yes', delays_correct: 'yes' };

  /** Runs the job over one article, and gives what became of it and the notices sent. */
  async function publish(db: Db, title: string, body: string, found: Partial<typeof extraction>) {
    await upsertSource(db, source);
    const llm: LlmClient = {
      stream: (req) =>
        new ScriptedLlm([
          req.tools[0]?.name === 'check_report'
            ? step('check_report', confirmed)
            : step('report_incident', { ...extraction, occurredOn: '2026-12-28', trains: [], ...found }),
        ]).stream(req),
    };
    const pages = new Map([
      [source.url, `<rss><channel><item><title>${title}</title><link>${URL_A}</link><description></description><pubDate>${vn('2026-12-28 09:50').toUTCString()}</pubDate></item></channel></rss>`],
      [URL_A, `<article class="max-w-3xl"><h1>${title}</h1><div class="prose"><p>${body}</p></div></article>`],
    ]);
    const clock = new DemoClock(null, () => NOW);
    const bus = new LiveBus();
    const events: BusEvent[] = [];
    bus.subscribe((e) => events.push(e));
    const live = createLiveService(db, { now: () => clock.now(), clock });
    const job = newsJob({ source, db, fetchText: async (url) => pages.get(url)!, llm, mode: 'on', now: () => NOW, clock, live, bus });
    await job.run(() => false);
    const [item] = await db.select().from(newsItems);
    return { outcome: [item?.status, item?.reason], notices: events.flatMap((e) => (e.type === 'notice' ? [e.notice] : [])) };
  }

  it('reports the delay of a main-line train and none for a train of another line', async () => {
    const db = await networkDb();
    // Both are under way at 10:00; LP3 is on the Hải Phòng line.
    const body = 'Sáng 28-12, sạt lở tại Km 50+000, tuyến đường sắt Bắc - Nam. Tàu LP3 chậm 45 phút. Tàu HĐ2 chậm 30 phút. Lực lượng chức năng đang khắc phục.';
    const { outcome, notices } = await publish(db, 'Sạt lở, đường sắt Bắc - Nam ách tắc', body, {
      stationFrom: '',
      stationTo: '',
      locationQuote: 'Km 50+000, tuyến đường sắt Bắc - Nam',
      trains: [
        { code: 'LP3', delayQuote: 'Tàu LP3 chậm 45 phút' },
        { code: 'HĐ2', delayQuote: 'Tàu HĐ2 chậm 30 phút' },
      ],
    });
    expect(outcome).toEqual(['published', null]);
    expect(await db.select().from(runEvents)).toMatchObject([{ trainCode: 'HĐ2', serviceDate: '2026-12-28', kind: 'delay', delayMin: 30 }]);
    expect(notices.map((n) => [n.kind, n.trainCode])).toEqual([['incident_stage', null], ['delay', 'HĐ2']]);
    expect(linesOf(notices.flatMap((n) => n.affected))).toEqual(['BN']);
  }, 60_000);

  it('places an article by a small station that no train serves, at the stored km', async () => {
    const past = <T extends Train>(t: T): T => ({ ...t, stops: t.stops.filter((s) => s.stationCode !== 'LHA') });
    const { trains, network } = data;
    const db = await networkDb({ ...data, trains: trains.map(past), network: { ...network, trains: network.trains.map(past) } });
    const body = 'Sáng 28-12, sạt lở tại khu vực ga La Hai trên tuyến đường sắt Bắc - Nam. Lực lượng chức năng đang khắc phục.';
    const { outcome } = await publish(db, 'Sạt lở, đường sắt Bắc - Nam ách tắc', body, {
      stationFrom: 'La Hai',
      stationTo: '',
      locationQuote: 'khu vực ga La Hai',
    });
    expect(outcome).toEqual(['published', null]);
    // From Phước Lãnh to Xuân Sơn Nam, the next station on each side.
    expect(await db.select().from(incidents)).toMatchObject([{ placeVi: 'khu vực ga La Hai', kmM: 1_139_200, kmEndM: 1_162_200 }]);
  }, 60_000);
});
