import { addDays, toInstant, type Train } from '@vr/core';
import { describe, expect, it } from 'vitest';
import trainsJson from '../../../data/curated/trains.json';
import { runChoices, runToBoard } from '../src/lib/run-to-board';

const timetable = trainsJson as Train[];
const train = (code: string) => timetable.find((x) => x.code === code)!;
/** A run as the server lists it. */
const run = (serviceDate: string, delayMin = 0) => ({ serviceDate, delayMin });
/** A time on 25/12 in Vietnam. */
const at = (hhmm: string) => new Date(`2026-12-25T${hhmm.length === 5 ? `${hhmm}:00` : hhmm}+07:00`);

describe("the run a station's board means", () => {
  it('is the one that leaves there next, for every train and station', () => {
    const wrong: string[] = [];
    for (const x of timetable)
      for (const s of x.stops.slice(0, -1)) {
        const next = addDays('2026-12-25', -s.dayOffset);
        const soon = new Date(toInstant(next, s.dayOffset, s.depMin!).getTime() - 50 * 60_000);
        const got = runToBoard(x, s.stationCode, [], soon);
        if (got !== next) wrong.push(`${x.code} ${s.stationCode}: ${got}, not ${next}`);
      }
    expect(wrong).toEqual([]);
  });

  it('is a late one as long as it is still to come', () => {
    // SE1 is due at Đà Nẵng at 13:29.
    expect(runToBoard(train('SE1'), 'DNA', [run('2026-12-24', 68)], at('14:36'))).toBe('2026-12-24');
    expect(runToBoard(train('SE1'), 'DNA', [run('2026-12-24', 68)], at('14:39'))).toBe('2026-12-25');
    expect(runToBoard(train('SE1'), 'DNA', [], at('14:36'))).toBe('2026-12-25');
  });

  it('is the one held at the station, whose delay comes in whole minutes', () => {
    expect(runToBoard(train('SE1'), 'DNA', [run('2026-12-24', 11)], at('13:40:29'))).toBe('2026-12-24');
  });

  it("is tomorrow's once today's has left the first station", () => {
    expect(runToBoard(train('SE1'), 'HNO', [], at('21:44'))).toBe('2026-12-25');
    expect(runToBoard(train('SE1'), 'HNO', [], at('21:47'))).toBe('2026-12-26');
  });

  it('is on a day the train runs', () => {
    // Bit 0 is Monday, and 25/12/2026 a Friday, whose run is at Huế on Saturday.
    expect(runToBoard({ ...train('SE1'), operatingDays: 1 << 4 }, 'HUE', [], at('09:00'))).toBe('2026-12-25');
    expect(runToBoard({ ...train('SE1'), operatingDays: 1 }, 'HUE', [], at('09:00'))).toBeUndefined();
  });

  it('is unknown for a station the train does not call at', () => {
    expect(runToBoard(train('SE1'), 'MKH', [], at('09:00'))).toBeUndefined();
  });
});

describe('the runs to choose from', () => {
  it('include the one shown, also when it leaves too late for the server to list it', () => {
    expect(runChoices([run('2026-12-24')], '2026-12-25')).toEqual(['2026-12-24', '2026-12-25']);
    expect(runChoices([run('2026-12-24'), run('2026-12-25')], '2026-12-24')).toEqual(['2026-12-24', '2026-12-25']);
    expect(runChoices([run('2026-12-24')], undefined)).toEqual(['2026-12-24']);
  });
});
