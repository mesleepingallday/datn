import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateDataset } from '../src/index';

const station = (code: string, lat: number, lng: number, extra: object = {}) => ({
  code,
  nameVi: `Ga ${code}`,
  nameEn: `${code} Station`,
  province: 'P',
  lat,
  lng,
  facilities: [],
  ...extra,
});

const stations = () => [station('HN', 21.0245, 105.8412), station('DN', 16.0718, 108.2093), station('SG', 10.782, 106.6772)];

const train = (stops: object[], code = 'SE1') => ({
  code,
  nameVi: 'Tàu',
  nameEn: 'Train',
  lineId: 'BN',
  operatingDays: 127,
  stops,
});

const goodStops = () => [
  { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 1165, km: 0 },
  { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: 630, depMin: 642, km: 791 },
  { stationCode: 'SG', seq: 3, dayOffset: 2, arrMin: 305, depMin: null, km: 1726 },
];

const withStop = (i: number, patch: object) => goodStops().map((s, j) => (j === i ? { ...s, ...patch } : s));

const errorsOf = (st: unknown, tr: unknown): string[] => {
  const r = validateDataset(st, tr);
  if (r.ok) throw new Error('expected failure');
  return r.errors;
};

describe('validateDataset', () => {
  it('rejects a train that lists a station twice', () => {
    const stops = withStop(2, { stationCode: 'DN' });
    expect(errorsOf(stations(), [train(stops)])[0]).toBe('SE1 repeats station DN');
  });

  it('accepts a valid dataset', () => {
    const r = validateDataset(stations(), [train(goodStops())]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.stations).toHaveLength(3);
      expect(r.data.trains[0]!.stops).toHaveLength(3);
    }
  });

  it('keeps the line of a train, and requires one', () => {
    const r = validateDataset(stations(), [train(goodStops()), { ...train(goodStops(), 'SE29'), lineId: 'QN' }]);
    expect(r.ok && r.data.trains.map((t) => t.lineId)).toEqual(['BN', 'QN']);
    const { lineId: _lineId, ...without } = train(goodStops());
    expect(errorsOf(stations(), [without])).toEqual(['train[0] lineId: Invalid input: expected string, received undefined']);
  });

  it('accepts optional aliases and defaults them to []', () => {
    const r = validateDataset(
      [station('HN', 21.0245, 105.8412, { aliases: ['Hanoi'] }), ...stations().slice(1)],
      [train(goodStops())],
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.stations[0]!.aliases).toEqual(['Hanoi']);
      expect(r.data.stations[1]!.aliases).toEqual([]);
    }
  });

  it('rejects empty or non-string aliases', () => {
    const bad = [station('HN', 21.0245, 105.8412, { aliases: ['', 3] }), ...stations().slice(1)];
    expect(errorsOf(bad, [train(goodStops())])).toHaveLength(2);
  });

  it('rejects an unknown station code in a stop', () => {
    expect(errorsOf(stations(), [train(withStop(2, { stationCode: 'XYZ' }))])).toEqual([
      'SE1 stop 3: unknown station XYZ',
    ]);
  });

  it('rejects seq that is not strictly increasing', () => {
    expect(errorsOf(stations(), [train(withStop(1, { seq: 1 }))])).toEqual([
      'SE1 stop 1: seq must be strictly increasing',
    ]);
  });

  it('rejects time going backwards', () => {
    expect(errorsOf(stations(), [train(withStop(2, { dayOffset: 0, arrMin: 100 }))])).toEqual([
      'SE1 stop 3: arrival is before previous departure',
    ]);
  });

  it('rejects arrival after departure at a stop', () => {
    expect(errorsOf(stations(), [train(withStop(1, { arrMin: 700, depMin: 650 }))])).toEqual([
      'SE1 stop 2: arrival is after departure',
    ]);
  });

  it('rejects km that does not increase', () => {
    expect(errorsOf(stations(), [train(withStop(2, { km: 791 }))])).toEqual([
      'SE1 stop 3: km must be strictly increasing',
    ]);
  });

  it('rejects a station missing nameEn', () => {
    const st = stations();
    delete (st[0] as Partial<ReturnType<typeof station>>).nameEn;
    const errs = errorsOf(st, [train(goodStops())]);
    expect(errs).toEqual(['station[0] nameEn: Invalid input: expected string, received undefined']);
  });

  it('rejects coordinates outside the Vietnam bbox', () => {
    const st = stations();
    st[0] = station('HN', 30, 105.8);
    st[1] = station('DN', 16, 120);
    expect(errorsOf(st, [])).toEqual([
      'station[0] lat: Too big: expected number to be <=24',
      'station[1] lng: Too big: expected number to be <=110',
    ]);
  });

  it('rejects duplicate station and train codes', () => {
    const errs = errorsOf([...stations(), station('HN', 21, 105.8)], [train(goodStops()), train(goodStops())]);
    expect(errs).toEqual(['duplicate station code HN', 'duplicate train code SE1']);
  });

  it('collects all errors instead of stopping at the first', () => {
    const stops = withStop(2, { stationCode: 'XYZ', km: 100 });
    expect(errorsOf(stations(), [train(stops)])).toEqual([
      'SE1 stop 3: unknown station XYZ',
      'SE1 stop 3: km must be strictly increasing',
    ]);
  });

  it('keeps the optional train type', () => {
    const r = validateDataset(stations(), [{ ...train(goodStops()), type: 'SE' }]);
    expect(r.ok && r.data.trains[0]).toMatchObject({ type: 'SE' });
    expect(validateDataset(stations(), [{ ...train(goodStops(), 'HĐ1'), type: 'HĐ' }]).ok).toBe(true);
    expect(errorsOf(stations(), [{ ...train(goodStops()), type: '' }])).toHaveLength(1);
  });

  const one = (stops: object[], extra: object = {}) => errorsOf(stations(), [{ ...train(stops), ...extra }]);

  it('rejects arrival earlier than the previous departure', () => {
    expect(one(withStop(1, { dayOffset: 0, arrMin: 100, depMin: 1200 }))).toEqual([
      'SE1 stop 2: arrival is before previous departure',
    ]);
  });

  it('rejects out-of-range and non-integer minutes', () => {
    expect(one(withStop(1, { arrMin: 1440 }))).toEqual(['train[0] stops.1.arrMin: Too big: expected number to be <=1439']);
    expect(one(withStop(1, { depMin: -1 }))).toEqual(['train[0] stops.1.depMin: Too small: expected number to be >=0']);
    expect(one(withStop(1, { depMin: 10.5 }))).toEqual(['train[0] stops.1.depMin: Invalid input: expected int, received number']);
  });

  it('rejects negative dayOffset and bad operatingDays', () => {
    expect(one(withStop(1, { dayOffset: -1 }))).toEqual(['train[0] stops.1.dayOffset: Too small: expected number to be >=0']);
    expect(one(goodStops(), { operatingDays: 0 })).toEqual(['train[0] operatingDays: Too small: expected number to be >=1']);
    expect(one(goodStops(), { operatingDays: 128 })).toEqual(['train[0] operatingDays: Too big: expected number to be <=127']);
  });

  it('rejects the bbox lower bounds', () => {
    const st = stations();
    st[0] = station('HN', 7, 105.8);
    st[1] = station('DN', 16, 101);
    expect(errorsOf(st, [])).toEqual([
      'station[0] lat: Too small: expected number to be >=8',
      'station[1] lng: Too small: expected number to be >=102',
    ]);
  });

  it('enforces null arrival at origin and null departure at terminus', () => {
    expect(one(withStop(0, { arrMin: 1000 }))).toEqual(['SE1 stop 1: origin stop must not have an arrival time']);
    expect(one(withStop(2, { depMin: 400 }))).toEqual(['SE1 stop 3: terminus stop must not have a departure time']);
  });

  it('accepts a departure-only intermediate stop', () => {
    expect(validateDataset(stations(), [train(withStop(1, { arrMin: null }))]).ok).toBe(true);
  });

  it('requires a departure time at intermediate stops', () => {
    expect(one(withStop(1, { depMin: null }))).toEqual(['SE1 stop 2: intermediate stop has no departure time']);
  });

  it('rejects a stop with neither arrival nor departure without a spurious time error', () => {
    expect(one(withStop(1, { arrMin: null, depMin: null }))).toEqual(['SE1 stop 2: stop has no arrival or departure time']);
    expect(one(withStop(2, { arrMin: null, depMin: null }))).toEqual(['SE1 stop 3: stop has no arrival or departure time']);
  });
});

// Each test starts a process, which is slow on a busy machine.
describe('data:check CLI', { timeout: 30_000 }, () => {
  const line = {
    id: 'BN',
    nameVi: 'Bắc–Nam',
    nameEn: 'North–South',
    shortVi: 'BN',
    shortEn: 'BN',
    kmMarkers: true,
    timetableDate: null,
    stations: goodStops().map((s) => ({ code: s.stationCode, km: s.km })),
  };
  const points = [
    { lat: 21.02, lng: 105.84, km: 0 },
    { lat: 10.78, lng: 106.67, km: 1726 },
  ];
  const run = (over: Record<string, unknown> = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'vr-data-'));
    const files = {
      'stations.json': stations(),
      'trains.json': [train(goodStops())],
      'network-trains.json': [train(goodStops().slice(1).map((s, i) => (i === 0 ? { ...s, arrMin: null } : s)), 'SNT1')],
      'lines.json': { lines: [line] },
      'line-tracks.json': { lines: { BN: { points } } },
      ...over,
    };
    for (const [name, content] of Object.entries(files)) {
      if (content !== undefined) writeFileSync(join(dir, name), JSON.stringify(content));
    }
    return spawnSync(process.execPath, ['--import', 'tsx', 'src/data-check-cli.ts'], {
      cwd: join(import.meta.dirname, '..'),
      env: { ...process.env, VR_DATA_DIR: dir },
      encoding: 'utf8',
    });
  };

  it('exits 0 on valid data', () => {
    const r = run();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('OK: 3 stations, 1 + 1 trains, 1 line\nBN: 2 trains, 3 stations, 2 track points\n');
  });

  it('exits 1 and prints errors on bad data', () => {
    const r = run({ 'trains.json': [train(withStop(2, { stationCode: 'XYZ' }))] });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('SE1 stop 3: unknown station XYZ');
  });

  it('names the files that are missing', () => {
    const r = run({ 'lines.json': undefined, 'trains.json': undefined });
    expect(r.status).toBe(1);
    expect(r.stderr).toBe('trains.json: file not found\nlines.json: file not found\n');
  });

  it('takes only trains of the main line in trains.json', () => {
    const r = run({ 'trains.json': [{ ...train(goodStops()), lineId: 'HP' }] });
    expect(r.status).toBe(1);
    expect(r.stderr).toBe('trains.json: SE1 is on line HP, not BN\n');
  });

  it('checks the network files too', () => {
    const r = run({ 'line-tracks.json': { lines: {} } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('line BN: no track');
  });
});
