import { readFileSync } from 'node:fs';
import { createDb, listNetworkLines, listSourceStates, listStations, listTrains, migrate, seedDataset, stations, timetableVersions, validateDataset, type Db } from '@vr/db';
import { beforeEach, describe, expect, it } from 'vitest';
import { IngestHttpError, type FetchText } from '../src/ingest/http';
import { syncTimetable } from '../src/ingest/timetable';
import { createLiveService } from '../src/live/service';

const read = (path: string) => readFileSync(new URL(`../../../data/${path}`, import.meta.url), 'utf8');

type Table = {
  chieu: 'L' | 'C';
  macTaus: string[];
  rows: { maGa: string; tenGa: string; km: number; gioTaus: Record<string, { gioDi: string; ngaySo: number }> }[];
};
type Tables = { L: string; C: string };

const official: Tables = {
  L: read('raw/giotaugiave/banggiotau-L.json'),
  C: read('raw/giotaugiave/banggiotau-C.json'),
};

/** The official tables with one direction edited. */
function variant(dir: 'L' | 'C', edit: (table: Table) => void): Tables {
  const table = JSON.parse(official[dir]) as Table;
  edit(table);
  return { ...official, [dir]: JSON.stringify(table) };
}

/** SE1 leaves Huế at another time. */
const atHue = (gioDi: string) =>
  variant('L', (t) => {
    t.rows.find((r) => r.maGa === 'HUE')!.gioTaus.SE1!.gioDi = gioDi;
  });

let db: Db;
let hour = 0;
let requests: string[] = [];

const sync = (tables: Tables) => {
  const fetchText: FetchText = async (url, hosts) => {
    requests.push(`${url} ${hosts.join()}`);
    return url.endsWith('/L') ? tables.L : tables.C;
  };
  hour += 1;
  return syncTimetable({ db, fetchText, now: () => new Date(Date.UTC(2026, 11, 22, hour)) });
};

const versions = async () =>
  (await db.select().from(timetableVersions)).sort((a, b) => +a.fetchedAt - +b.fetchedAt);
const statuses = async () => (await versions()).map((v) => v.status);
const hueDeparture = async () =>
  (await listTrains(db)).find((t) => t.code === 'SE1')!.stops.find((s) => s.stationCode === 'HUE')!.depMin;

beforeEach(async () => {
  hour = 0;
  requests = [];
  db = await createDb('pglite:memory');
  await migrate(db);
  const curated = validateDataset(JSON.parse(read('curated/stations.json')), JSON.parse(read('curated/trains.json')));
  if (!curated.ok) throw new Error(curated.errors.join('\n'));
  await seedDataset(db, curated.data);
}, 30_000);

describe('syncTimetable', () => {
  it('fetches both directions and records a baseline when nothing changed', async () => {
    expect(await sync(official)).toEqual({ outcome: 'unchanged' });
    expect(requests).toEqual([
      'https://giotaugiave.dsvn.vn/api/banggiotau/L giotaugiave.dsvn.vn',
      'https://giotaugiave.dsvn.vn/api/banggiotau/C giotaugiave.dsvn.vn',
    ]);
    expect((await listSourceStates(db)).map((s) => s.id)).toEqual(['giotaugiave']);
    expect(await versions()).toMatchObject([{ status: 'active', diff: null, raw: { L: { chieu: 'L' }, C: { chieu: 'C' } } }]);

    expect(await sync(official)).toEqual({ outcome: 'unchanged' });
    expect(await versions()).toMatchObject([{ status: 'active', lastSeenAt: new Date(Date.UTC(2026, 11, 22, 2)) }]);
  });

  it('applies a change only when a second fetch confirms it', async () => {
    await sync(official);
    const before = await listTrains(db);
    const stationsBefore = await listStations(db);
    const changed = atHue('10:59:00');

    const first = await sync(changed);
    expect(first.outcome).toBe('candidate');
    expect(first.diff!.changed).toMatchObject([{ trainCode: 'SE1', stops: [{ stationCode: 'HUE' }] }]);
    expect(first.diff!.changed[0]!.stops[0]!.after).toBe('10:59+1');
    expect(await listTrains(db)).toEqual(before);
    expect(await statuses()).toEqual(['active', 'candidate']);

    const second = await sync(changed);
    expect(second).toEqual({ outcome: 'applied', diff: first.diff });
    expect(await hueDeparture()).toBe(10 * 60 + 59);
    expect(await statuses()).toEqual(['superseded', 'active']);
    expect(await listStations(db)).toEqual(stationsBefore);

    expect(await sync(changed)).toEqual({ outcome: 'unchanged' });
    expect(await statuses()).toEqual(['superseded', 'active']);
  });

  it('does not take another key or row order for a change', async () => {
    await sync(official);
    const shuffled = variant('L', (t) => {
      t.macTaus.reverse();
      t.rows.reverse();
    });
    expect(await sync(shuffled)).toEqual({ outcome: 'unchanged' });
    expect(await versions()).toHaveLength(1);
  });

  it('keeps station facilities and aliases when it applies a change', async () => {
    await db.update(stations).set({ facilities: ['wifi'], aliases: ['Cố đô'] });
    const keep = (await listStations(db)).map((s) => ({ code: s.code, facilities: s.facilities, aliases: s.aliases }));
    await sync(atHue('10:59:00'));
    expect((await sync(atHue('10:59:00'))).outcome).toBe('applied');

    const after = await listStations(db);
    for (const s of keep) {
      const now = after.find((a) => a.code === s.code)!;
      expect(now.facilities).toEqual(['wifi']);
      // The converter has its own aliases for a few stations; those are added to the old ones.
      if (s.code === 'HUE') expect(now.aliases).toEqual(['Cố đô', 'Hue']);
      else if (!['HNO', 'SGO', 'DNA', 'NTR', 'MMA', 'VIN'].includes(s.code)) expect(now.aliases).toEqual(['Cố đô']);
    }
  });

  it('drops a candidate that the next fetch does not confirm', async () => {
    await sync(official);
    await sync(atHue('10:59:00'));
    expect(await sync(official)).toEqual({ outcome: 'unchanged' });
    expect(await versions()).toMatchObject([
      { status: 'active' },
      { status: 'rejected', rejectReason: 'not_confirmed' },
    ]);
  });

  it('makes a third, different table the new candidate', async () => {
    await sync(atHue('10:58:00'));
    expect((await sync(atHue('10:59:00'))).outcome).toBe('candidate');
    expect(await versions()).toMatchObject([
      { status: 'rejected', rejectReason: 'not_confirmed' },
      { status: 'candidate' },
    ]);
  });

  it('makes the fetched table the active version again after the database was reseeded', async () => {
    const changed = atHue('10:59:00');
    await sync(changed);
    await sync(changed);
    const curated = validateDataset(JSON.parse(read('curated/stations.json')), JSON.parse(read('curated/trains.json')));
    if (curated.ok) await seedDataset(db, curated.data);

    expect(await sync(official)).toEqual({ outcome: 'unchanged' });
    expect(await versions()).toMatchObject([{ status: 'superseded' }, { status: 'active', diff: null }]);
  });

  it('activates the candidate itself when the database already has its content', async () => {
    const curated = validateDataset(JSON.parse(read('curated/stations.json')), JSON.parse(read('curated/trains.json')));
    if (!curated.ok) throw new Error('invalid');
    const changed = atHue('10:59:00');
    await sync(changed);
    for (const stop of curated.data.trains.find((t) => t.code === 'SE1')!.stops) {
      if (stop.stationCode === 'HUE') stop.depMin = 10 * 60 + 59;
    }
    await seedDataset(db, curated.data);

    expect(await sync(changed)).toEqual({ outcome: 'unchanged' });
    expect(await statuses()).toEqual(['active']);
  });

  it('leaves no candidate behind when the active version is confirmed', async () => {
    const curated = validateDataset(JSON.parse(read('curated/stations.json')), JSON.parse(read('curated/trains.json')));
    if (!curated.ok) throw new Error('invalid');
    await sync(official);
    await db.$client.exec("update train_stops set dep_min = dep_min + 1 where train_code = 'SE1' and station_code = 'HUE'");
    expect((await sync(official)).outcome).toBe('candidate');
    await seedDataset(db, curated.data);

    expect(await sync(official)).toEqual({ outcome: 'unchanged' });
    expect(await statuses()).toEqual(['superseded', 'active']);
  });

  /** Both directions edited. */
  const both = (edit: (table: Table) => void): Tables => ({ L: variant('L', edit).L, C: variant('C', edit).C });
  const times = (table: Table) => table.rows.flatMap((r) => Object.values(r.gioTaus));

  /** SE1's calls in line order, edited. */
  const se1 = (edit: (calls: { gioDi: string; ngaySo: number }[]) => void) =>
    variant('L', (t) => edit([...t.rows].sort((a, b) => a.km - b.km).flatMap((r) => r.gioTaus.SE1 ?? [])));

  const implausible: [name: string, tables: Tables, reason: RegExp][] = [
    ['SE1 a day late at every stop', se1((calls) => calls.forEach((x) => (x.ngaySo += 1))), /^implausible:SE1 origin day$/],
    ['SE1 a day late at its last stop', se1((calls) => (calls.at(-1)!.ngaySo += 1)), /^implausible:SE1 leg [A-Z]+ to SGO too long$/],
    ['SE1 leaving at 02:00 instead of 21:45', se1((calls) => (calls[0]!.gioDi = '02:00:00')), /^implausible:SE1 leg HNO to [A-Z]+ too long$/],
    ['only the first and last row', both((t) => (t.rows = [t.rows[0]!, t.rows.at(-1)!])), /^implausible:SE\d+ too few stops$/],
    ['cut off rows', both((t) => (t.rows = t.rows.slice(0, t.rows.length - 3))), /^implausible:SE\d+ terminus changed$/],
    ['every time 00:00', both((t) => times(t).forEach((x) => Object.assign(x, { gioDi: '00:00:00', ngaySo: 0 }))), /^implausible:SE\d+ speed$/],
    ['every time 00:00 on the right days', both((t) => times(t).forEach((x) => (x.gioDi = '00:00:00'))), /^implausible:SE\d+ no time between [A-Z]+ and [A-Z]+$/],
    ['a last stop nine days later', both((t) => Object.values(t.rows.at(-1)!.gioTaus).forEach((x) => (x.ngaySo = 9))), /^bad_format$/],
  ];

  it.each(implausible)('never applies a table with %s', async (_name, tables, reason) => {
    const before = await listTrains(db);
    for (let i = 0; i < 2; i++) {
      const result = await sync(tables);
      expect(result.outcome).toBe('rejected');
      expect(result.reason).toMatch(reason);
    }
    expect(await listTrains(db)).toEqual(before);
    expect(await statuses()).toEqual(['rejected']);
  });

  it('takes the official table into an empty database', async () => {
    await seedDataset(db, { stations: [], trains: [] });
    expect((await sync(official)).outcome).toBe('candidate');
    expect((await sync(official)).outcome).toBe('applied');
    expect(await listTrains(db)).toHaveLength(10);
  });

  it('keeps a station that no train serves any more, until one serves it again', async () => {
    await db.$client.exec(`update stations set facilities = '["wifi"]', aliases = '["Phủ"]' where code = 'PLY'`);
    const before = await listStations(db);
    const without = both((t) => (t.rows = t.rows.filter((r) => r.maGa !== 'PLY')));
    const network = async () => (await createLiveService(db, { now: () => new Date() }).network()).line.map((s) => s.code);
    const served = await network();

    await sync(without);
    expect((await sync(without)).outcome).toBe('applied');
    expect(await listStations(db)).toEqual(before);
    expect(await network()).toEqual(served.filter((code) => code !== 'PLY'));

    await sync(official);
    expect((await sync(official)).outcome).toBe('applied');
    expect(await listStations(db)).toEqual(before);
    expect(await network()).toContain('PLY');
  });

  it('keeps the km of the line when a new northbound train ends mid-line', async () => {
    const places = async () => (await listNetworkLines(db))[0]!.stations.map((s) => [s.code, s.km]);
    const before = await places();
    // SE22 runs as SE2 does, from Sài Gòn to Đà Nẵng only.
    const withSe22 = variant('C', (t) => {
      t.macTaus.push('SE22');
      const rows = [...t.rows].sort((a, b) => a.km - b.km);
      for (const r of rows.slice(0, rows.findIndex((x) => x.maGa === 'DNA') + 1)) {
        if (r.gioTaus.SE2) r.gioTaus.SE22 = { ...r.gioTaus.SE2 };
      }
    });
    await sync(withSe22);
    expect(await sync(withSe22)).toMatchObject({ outcome: 'applied', diff: { added: ['SE22'] } });
    expect(await places()).toEqual(before);
  });

  it('confirms a candidate when a km differs by less than the diff shows', async () => {
    const km = (value: number) => {
      const tables = JSON.parse(atHue('10:59:00').L) as Table;
      tables.rows.find((r) => r.maGa === 'HUE')!.km = value;
      return { ...official, L: JSON.stringify(tables) };
    };
    await sync(km(688.3));
    expect((await sync(km(688.31))).outcome).toBe('applied');
  });

  const onlyFewTrains: Tables = {
    L: variant('L', (t) => (t.macTaus = ['SE1', 'SE3'])).L,
    C: variant('C', (t) => (t.macTaus = ['SE2', 'SE4'])).C,
  };
  const rejected: [name: string, tables: Tables, reason: string | RegExp][] = [
    ['no rows', variant('L', (t) => (t.rows = [])), 'empty'],
    ['no trains', variant('C', (t) => (t.macTaus = [])), 'empty'],
    ['fewer than 8 trains', onlyFewTrains, 'too_few_trains'],
    ['a station without coordinates', variant('L', (t) => (t.rows[1]!.maGa = 'XYZ')), 'unknown_station:XYZ'],
    ['HTML instead of JSON', { ...official, L: '<!doctype html>' }, 'bad_format'],
    ['another JSON shape', { ...official, C: '{"error":"busy"}' }, 'bad_format'],
    ['a time that is no time', atHue('25:00:00'), 'bad_format'],
    ['a time with seconds', atHue('10:59:30'), 'bad_format'],
    ['a fourth day', variant('L', (t) => (t.rows.at(-1)!.gioTaus.SE1!.ngaySo = 4)), 'bad_format'],
    ['a NUL in a string', variant('L', (t) => (t.rows[0]!.tenGa = 'Hà\u0000Nội')), 'bad_format'],
    [
      'a station listed twice',
      variant('L', (t) => {
        const i = t.rows.findIndex((r) => r.maGa === 'HUE');
        t.rows.splice(i + 1, 0, { ...t.rows[i]!, km: t.rows[i]!.km + 1 });
      }),
      /^invalid:SE\d+ repeats station HUE$/,
    ],
    ['km that go nowhere', variant('L', (t) => (t.rows[2]!.km = t.rows[1]!.km)), /^invalid:SE\d+ stop 3: km /],
  ];

  it.each(rejected)('rejects %s', async (_name, tables, reason) => {
    const before = await listTrains(db);
    const result = await sync(tables);
    expect(result.outcome).toBe('rejected');
    expect(result.reason).toMatch(reason instanceof RegExp ? reason : new RegExp(`^${reason}$`));
    expect(await listTrains(db)).toEqual(before);
    expect(await versions()).toMatchObject([{ status: 'rejected', rejectReason: result.reason }]);
  });

  it('counts the same rejected content once', async () => {
    const html = { ...official, L: '<!doctype html>' };
    await sync(html);
    await sync(html);
    expect(await versions()).toMatchObject([
      { raw: null, fetchedAt: new Date(Date.UTC(2026, 11, 22, 1)), lastSeenAt: new Date(Date.UTC(2026, 11, 22, 2)) },
    ]);
    await sync({ ...official, L: '<!doctype html><p>' });
    expect(await versions()).toHaveLength(2);
  });

  it('keeps the candidate across a rejected fetch', async () => {
    await sync(atHue('10:59:00'));
    await sync({ ...official, L: 'oops' });
    expect((await sync(atHue('10:59:00'))).outcome).toBe('applied');
  });

  it('changes nothing when applying fails', async () => {
    const changed = atHue('10:59:00');
    await sync(changed);
    const before = await listTrains(db);
    await db.$client.exec(`
      create function refuse() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$;
      create trigger refuse before insert on train_stops for each row execute function refuse();
    `);
    await expect(sync(changed)).rejects.toThrow();
    expect(await listTrains(db)).toEqual(before);
    expect(await statuses()).toEqual(['candidate']);
  });

  it('passes a failed fetch on and changes nothing', async () => {
    const failure = new IngestHttpError('STATUS', 'HTTP 503');
    const fetchText: FetchText = async () => {
      throw failure;
    };
    await expect(syncTimetable({ db, fetchText, now: () => new Date() })).rejects.toBe(failure);
    expect(await versions()).toEqual([]);
  });
});
