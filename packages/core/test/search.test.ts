import { describe, expect, it } from 'vitest';
import { searchJourneys } from '../src/index';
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
    expect(j?.from).toBe(SE1.stops[0]);
    expect(j?.to).toBe(SE1.stops[2]);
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
});
