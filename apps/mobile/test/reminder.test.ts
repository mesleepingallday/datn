import type { StopEstimateDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { addFollow, markReminded, parseFollows, serializeFollows, type Follow } from '../src/lib/follows';
import { createI18n } from '../src/lib/i18n';
import { alertTag, queueAlert, type Alert } from '../src/lib/notify';
import { boardingStop, REMIND_BEFORE_MIN, reminderFor } from '../src/lib/reminder';
import { trainLink } from '../src/lib/station-calls';

/** A time on 25/12 in Vietnam. */
const at = (hhmm: string) => new Date(`2026-12-25T${hhmm.length === 5 ? `${hhmm}:00` : hhmm}+07:00`);

/** What a reminder reads of a stop. */
const stop = (stationCode: string, expected: string | null, extra: Partial<StopEstimateDto> = {}) =>
  ({
    stationCode,
    expectedAt: expected === null ? null : at(expected).toISOString(),
    delayMin: 0,
    passed: false,
    ...extra,
  }) as StopEstimateDto;

const stops = [stop('VIN', '03:28', { passed: true }), stop('HUE', '10:30'), stop('DNA', '13:29'), stop('SGO', '23:10')];
const follow = (fromCode?: string): Follow => ({ trainCode: 'SE1', serviceDate: '2026-12-24', fromCode, addedAt: 'a' });

const names: Record<string, string> = { VIN: 'Vinh', HUE: 'Huế', DNA: 'Đà Nẵng' };
const opts = (now: string, lang: 'vi' | 'en' = 'vi') => {
  const i18n = createI18n(lang);
  return {
    now: at(now),
    t: (key: string, params: Record<string, string>) => i18n.t(key, params),
    stationName: (code: string) => names[code] ?? code,
  };
};

describe('boardingStop', () => {
  it('is the station the passenger chose', () => {
    expect(boardingStop(stops, 'HUE')?.stationCode).toBe('HUE');
  });
  it('is the first station when none was chosen, or nobody can board there', () => {
    expect(boardingStop(stops)?.stationCode).toBe('VIN');
    expect(boardingStop(stops, 'XYZ')?.stationCode).toBe('VIN');
    expect(boardingStop(stops, 'SGO')?.stationCode).toBe('VIN');
  });
});

describe('reminderFor', () => {
  const state = (now: string, stopsNow = stops, from = 'HUE') => reminderFor(follow(from), { stops: stopsNow }, opts(now)).state;

  it('is due 45 minutes before the train leaves, a few seconds ahead of the alarm', () => {
    expect(reminderFor(follow('HUE'), { stops }, opts('09:00'))).toMatchObject({ state: 'wait', at: at('09:45').getTime() });
    expect(state('09:44:54')).toBe('wait');
    expect(state('09:44:55')).toBe('due');
    expect(state('10:29')).toBe('due');
  });

  it('has nothing to say once the train has left', () => {
    expect(state('10:30')).toBe('left');
    expect(state('09:50', stops, 'VIN')).toBe('left');
    // The run can be newer than the last clock reading: what it says about having passed counts.
    expect(state('10:29', [stop('VIN', '03:28', { passed: true }), stop('HUE', '10:30', { passed: true }), stop('SGO', '23:10')])).toBe('left');
  });

  it('waits for a time when nobody knows when the train will leave', () => {
    expect(state('10:00', [stop('VIN', '03:28', { passed: true }), stop('HUE', null), stop('SGO', null)])).toBe('unknown');
  });

  it('says which train, where, when, and what to do', () => {
    const r = reminderFor(follow('HUE'), { stops }, opts('09:50'));
    expect(r).toMatchObject({
      state: 'due',
      alert: {
        title: 'SE1 rời Huế lúc 10:30',
        body: 'Nếu đi, hãy chuẩn bị hành lý và ra ga.',
        trainCode: 'SE1',
        serviceDate: '2026-12-24',
      },
    });
    expect(reminderFor(follow('HUE'), { stops }, opts('09:50', 'en'))).toMatchObject({
      alert: { title: 'SE1 leaves Huế at 10:30', body: 'If you are taking it, pack up and head to the station.' },
    });
  });

  it('says how late the train is, from 5 minutes', () => {
    const late = (delayMin: number, lang: 'vi' | 'en' = 'vi') => {
      const r = reminderFor(follow('DNA'), { stops: [stop('HUE', '10:30'), stop('DNA', '14:37', { delayMin }), stop('SGO', '23:59')] }, opts('14:00', lang));
      return 'alert' in r ? r.alert : null;
    };
    expect(late(68)).toMatchObject({
      title: 'SE1 rời Đà Nẵng lúc 14:37',
      body: 'Tàu chậm 68 phút. Nếu đi, hãy chuẩn bị hành lý và ra ga.',
    });
    expect(late(5)?.body).toMatch(/^Tàu chậm 5 phút\./);
    expect(late(4)?.body).toBe('Nếu đi, hãy chuẩn bị hành lý và ra ga.');
    expect(late(68, 'en')?.body).toBe('The train is 68 minutes late. If you are taking it, pack up and head to the station.');
  });

  it("stands beside the run's notice, not in its place", () => {
    const r = reminderFor(follow('HUE'), { stops }, opts('09:50'));
    const reminder = 'alert' in r ? r.alert : null;
    expect(reminder && alertTag(reminder)).toBe('SE1@2026-12-24|remind');
    expect(alertTag({ runKey: 'SE1@2026-12-24' })).toBe('SE1@2026-12-24');
  });

  it('follows SE1 through the Hải Vân incident, boarding at Đà Nẵng', () => {
    // The expected time at Đà Nẵng after each step of the scenario.
    const steps: [now: string, expected: string | null][] = [
      ['12:29', '13:29'],
      ['12:32', '13:39'],
      ['12:54', null],
      ['12:56', null],
      ['13:06', '14:24'],
      ['13:21', '14:24'],
      ['13:24', '14:39'],
      ['13:50', '14:39'],
      ['13:52', '14:37'],
    ];
    const seen = steps.map(([now, expected]) => state(now, [stop('HUE', '10:30', { passed: true }), stop('DNA', expected), stop('SGO', '23:59')], 'DNA'));
    expect(seen).toEqual(['wait', 'wait', 'unknown', 'unknown', 'wait', 'wait', 'wait', 'wait', 'due']);
  });
});

describe('the reminded mark', () => {
  const se1 = follow('HUE');
  const se3: Follow = { trainCode: 'SE3', serviceDate: '2026-12-24', addedAt: 'a' };

  it('goes on that run only', () => {
    const list = markReminded([se1, se3], 'SE1', '2026-12-24', 'hai-van-x1');
    expect(list.map((f) => f.remindedIn)).toEqual(['hai-van-x1', undefined]);
    expect(markReminded([se1], 'SE1', '2026-12-25', 'hai-van-x1')).toEqual([se1]);
  });

  it('survives a restart of the app, also for real time, whose epoch is empty', () => {
    for (const epoch of ['hai-van-x1', '']) {
      const stored = serializeFollows(markReminded([se1], 'SE1', '2026-12-24', epoch));
      expect(parseFollows(stored)[0]?.remindedIn).toBe(epoch);
    }
    expect(parseFollows(JSON.stringify([{ ...se1, remindedIn: 7 }]))[0]?.remindedIn).toBeUndefined();
  });

  it('is gone when the run is followed again', () => {
    const list = addFollow(markReminded([se1], 'SE1', '2026-12-24', ''), { ...se1, addedAt: 'b' });
    expect(list[0]?.remindedIn).toBeUndefined();
  });
});

describe('alerts waiting for the banner', () => {
  const notice = (id: string, runKey = 'SE1@2026-12-24'): Alert => ({ id, runKey, title: id, body: '', trainCode: 'SE1', serviceDate: '2026-12-24' });
  const remind = (runKey = 'SE1@2026-12-24'): Alert => ({ ...notice(`${runKey}|remind`, runKey), reminder: true });
  const ids = (queue: readonly Alert[]) => queue.map((a) => a.id);

  it('shows the reminder after the notice on screen, not over it', () => {
    expect(ids(queueAlert([notice('moving again')], remind()))).toEqual(['moving again', 'SE1@2026-12-24|remind']);
  });

  it('shows a newer notice at once in place of the last one, as before', () => {
    expect(ids(queueAlert([notice('late')], notice('stopped')))).toEqual(['stopped']);
    expect(ids(queueAlert([notice('late')], notice('SE3 late', 'SE3@2026-12-24')))).toEqual(['SE3 late']);
    expect(ids(queueAlert([notice('late'), remind()], notice('stopped')))).toEqual(['stopped', 'SE1@2026-12-24|remind']);
  });

  it('lets a reminder be read before the next notice', () => {
    expect(ids(queueAlert([remind()], notice('late')))).toEqual(['SE1@2026-12-24|remind', 'late']);
  });

  it('gives every run its own reminder', () => {
    expect(ids(queueAlert([remind()], remind('SE3@2026-12-24')))).toEqual(['SE1@2026-12-24|remind', 'SE3@2026-12-24|remind']);
  });
});

describe("a train opened from a station's board", () => {
  it('boards at that station', () => {
    expect(trainLink({ trainCode: 'SE1', stationCode: 'HUE', terminates: false })).toEqual({
      pathname: '/train/[code]',
      params: { code: 'SE1', from: 'HUE' },
    });
  });

  it('has no boarding station when it ends there', () => {
    expect(trainLink({ trainCode: 'SE1', stationCode: 'SGO', terminates: true })).toEqual({
      pathname: '/train/[code]',
      params: { code: 'SE1' },
    });
  });
});

describe('the question before the permission', () => {
  it('says that the app also reminds you to leave for the station, and how long before', () => {
    const ask = (lang: 'vi' | 'en') => createI18n(lang).t('notify.permissionBody', { min: REMIND_BEFORE_MIN });
    expect(ask('vi')).toContain('nhắc bạn ra ga trước 45 phút');
    expect(ask('en')).toContain('remind you to leave for the station 45 minutes ahead');
  });
});
