import { describe, expect, it } from 'vitest';
import { searchJourneys } from '../src/index';
import { toInstant, type Train } from '../src/index';
import { SE1, trains } from './fixtures';

describe('searchJourneys', () => {
  it('finds southbound SE1 HN→SG', () => {
    // Sunday: the Mon–Fri SE5 does not run, so only SE1 matches.
    const journeys = searchJourneys(trains, 'HN', 'SG', '2026-12-06');
    expect(journeys).toHaveLength(1);
    const [j] = journeys;
    expect(j?.trainCode).toBe('SE1');
    expect(j?.serviceDate).toBe('2026-12-06');
    // 19:25 on day 0 → 05:05 on day 2 = 33h40m.
    expect(j?.durationMin).toBe(2020);
    expect(j?.departAt.toISOString()).toBe('2026-12-06T12:25:00.000Z');
    expect(j?.arriveAt.toISOString()).toBe('2026-12-07T22:05:00.000Z');
    expect(j?.distanceKm).toBe(1726);
    expect(j?.intermediateStops).toBe(1);
    expect(j?.arrivalIsEstimate).toBe(false);
    expect(j?.from).toBe(SE1.stops[0]);
    expect(j?.to).toBe(SE1.stops[2]);
    expect(j?.boardingDate).toBe('2026-12-06');
    expect(j?.departLocal).toBe('2026-12-06 19:25');
    expect(j?.arriveLocal).toBe('2026-12-08 05:05');
  });

  it('gives boarding date and local times at the stations, after midnight (SE6-style)', () => {
    // Northbound: leaves the origin 20:00 on day 0, leaves DN 02:01 on day 1, reaches HUE 04:40 day 1.
    const train: Train = {
      code: 'SE6',
      nameVi: 'SE6',
      nameEn: 'SE6',
      lineId: 'BN',
      operatingDays: 127,
      stops: [
        { stationCode: 'SG', seq: 1, dayOffset: 0, arrMin: null, depMin: 20 * 60, km: 0 },
        { stationCode: 'DN', seq: 2, dayOffset: 1, arrMin: null, depMin: 2 * 60 + 1, km: 935 },
        { stationCode: 'HUE', seq: 3, dayOffset: 1, arrMin: null, depMin: 4 * 60 + 40, km: 1038 },
        { stationCode: 'HN', seq: 4, dayOffset: 2, arrMin: 4 * 60, depMin: null, km: 1726 },
      ],
    };
    const [j] = searchJourneys([train], 'DN', 'HUE', '2026-12-01');
    expect(j?.serviceDate).toBe('2026-11-30');
    expect(j?.boardingDate).toBe('2026-12-01');
    expect(j?.departAt.toISOString()).toBe('2026-11-30T19:01:00.000Z');
    expect(j?.departLocal).toBe('2026-12-01 02:01');
    expect(j?.arriveLocal).toBe('2026-12-01 04:40');
  });

  it('ignores wrong direction', () => {
    const journeys = searchJourneys(trains, 'DN', 'HN', '2026-12-02');
    expect(journeys.map((j) => j.trainCode)).toEqual(['SE2']);
    const [j] = journeys;
    expect(j?.serviceDate).toBe('2026-12-01');
    expect(j?.distanceKm).toBe(1726 - 935);
    expect(j?.intermediateStops).toBe(0);
  });

  it('resolves boarding date at boarding station', () => {
    const journeys = searchJourneys(trains, 'DN', 'SG', '2026-12-02');
    const se1 = journeys.find((j) => j.trainCode === 'SE1');
    expect(se1?.serviceDate).toBe('2026-12-01');
    // Departs DN 10:42 on 02-Dec VN, i.e. 03:42Z.
    expect(se1?.departAt.toISOString()).toBe('2026-12-02T03:42:00.000Z');
  });

  it('respects operating days', () => {
    // Sunday 2026-12-06 at the origin: SE5 does not run.
    expect(searchJourneys(trains, 'HN', 'SG', '2026-12-06').map((j) => j.trainCode)).not.toContain('SE5');
    // Boarding DN on Monday 07-Dec means SE5 left HN on Sunday 06-Dec: absent.
    expect(searchJourneys(trains, 'DN', 'SG', '2026-12-07').map((j) => j.trainCode)).toEqual(['SE1']);
    // Control: boarding DN on Saturday 05-Dec means a Friday origin: present.
    expect(searchJourneys(trains, 'DN', 'SG', '2026-12-05').map((j) => j.trainCode)).toContain('SE5');
  });

  it('sorts by departure time', () => {
    // Friday: SE5 (08:50) leaves before SE1 (19:25).
    const journeys = searchJourneys(trains, 'HN', 'SG', '2026-12-04');
    expect(journeys.map((j) => j.trainCode)).toEqual(['SE5', 'SE1']);
  });

  it('from === to returns []', () => {
    expect(searchJourneys(trains, 'DN', 'DN', '2026-12-02')).toEqual([]);
  });

  it('uses departure as an estimated arrival at a departure-only stop', () => {
    const train: Train = {
      ...SE1,
      stops: [
        { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 600, km: 0 },
        { stationCode: 'DN', seq: 2, dayOffset: 0, arrMin: null, depMin: 700, km: 791 },
        { stationCode: 'SG', seq: 3, dayOffset: 1, arrMin: 300, depMin: null, km: 1726 },
      ],
    };
    const [j] = searchJourneys([train], 'HN', 'DN', '2026-12-06');
    expect(j?.arrivalIsEstimate).toBe(true);
    expect(j?.arriveAt).toEqual(toInstant('2026-12-06', 0, 700));
    expect(j?.durationMin).toBe(100);
  });
});
