/**
 * The Hải Vân scenario (ADR-0003): heavy rain, then a fallen tree on the Hải Vân
 * pass stops SE1, two northbound trains and every other train that would get
 * there, or leave its last stop before it, while the line is closed. Pure and
 * deterministic: it turns SE1's service date into the exact feed rows, fitted
 * to the timetable with the live engine.
 *
 * T0 is when SE1, reported 10 min late in the rain, gets to the tree at
 * Km 765+200 (between Lăng Cô Km 755 and Đà Nẵng Km 791), floored to the minute so
 * it stops just short of it. On the curated timetable, SE1 leaving Hà Nội on
 * day D, everything happens on D+1 (VN time):
 *
 *   T0−22 12:32  SE1 reported 10 min late (speed restriction in heavy rain)
 *   T0    12:54  fallen tree announced; SE1 stops
 *   +2    12:56  SE4 (left Đà Nẵng 12:28) stops on the line south of the tree
 *   +12   13:06  being handled, reopening expected 13:39
 *   +27   13:21  SE2 held at Đà Nẵng at its departure
 *   +30   13:24  estimate pushed back 15 min, to 13:54
 *   +44   13:38  SE17 (left Huế 11:05) stops on the line north of the tree;
 *                SE24 held at Đà Nẵng at its departure
 *   +56   13:50  line reopened
 *   +58   13:52  SE1 moves again (68 min late)
 *   +60   13:54  SE4 moves again
 *   +62   13:56  SE2 leaves Đà Nẵng
 *   +65   13:59  SE17 moves again
 *   +68   14:02  SE24 leaves Đà Nẵng
 *   +75   14:09  SE1 reported 63 min late: below the 10-min notice gate
 *   +90   14:24  normal operations
 *
 * SE1, SE4 and SE2 are scripted; the others (SE17 and SE24 above) come
 * from the timetable, see `queueAtSite`. SE11 left Huế before T0 and gets to the
 * site at 14:00, after the line reopens, so it is left alone.
 */
import {
  addDays,
  candidateServiceDates,
  isOperating,
  isValidLocalDate,
  runState,
  timeAtKm,
  toInstant,
  vnToday,
  type IncidentStage,
  type LocalDate,
  type NetworkStation,
  type RunEvent,
  type RunInput,
  type Train,
} from '@vr/core';
import type { IncidentInput, IncidentUpdateInput, RunEventInput } from '@vr/db';

export type ScenarioInput = {
  /** Every train of the main line. */
  trains: Train[];
  /** The main line's stations in km order. */
  line: NetworkStation[];
  /** SE1's service date (the VN date it leaves Hà Nội); the scenario plays out the next day. */
  serviceDate: LocalDate;
  /** A token unique to this start (letters, digits, `-`): every row id carries it. */
  nonce: string;
};

export type ScenarioStep = { at: Date; titleVi: string; titleEn: string };

export type Scenario = {
  id: 'hai-van';
  /** `hai-van-<nonce>`: the scenario id of every incident and run event, so a reset deletes by it. */
  epoch: string;
  /** Where the frozen demo clock starts, a few minutes before the first step. */
  clockStart: Date;
  /** The distinct instants at which rows become visible, in order. */
  steps: ScenarioStep[];
  /** Insert incidents first: updates and stop events reference them. */
  incidents: IncidentInput[];
  updates: IncidentUpdateInput[];
  events: RunEventInput[];
};

const MIN = 60_000;

/** The fallen tree, line km on the Hải Vân pass. */
export const SITE_KM = 765.2;
const RAIN_DELAY_MIN = 10;
/** The rain delay is reported this long before SE1 is due at the site on time. */
const RAIN_REPORT_BEFORE_DUE_MIN = 12;
/** SE1 makes up this much after it restarts: less than the 10-min notice gate. */
const MADE_UP_MIN = 5;
const CLOCK_LEAD_MIN = 3;
const QUEUE_GAP_MIN = 3;
/** Minutes after T0. */
const AFTER = {
  se4Stops: 2,
  handling: 12,
  clearFirst: 45,
  revised: 30,
  clearRevised: 60,
  reopened: 56,
  se1Resumes: 58,
  se4Resumes: 60,
  se2Resumes: 62,
  /** The first of the other trains; the rest follow `QUEUE_GAP_MIN` apart. */
  queueResumes: 65,
  se1MakesUp: 75,
  normal: 90,
} as const;

type Run = { train: Train; serviceDate: LocalDate };
type Beat = ScenarioStep & { updates?: IncidentUpdateInput[]; events?: RunEventInput[] };

function runOf(trains: Train[], code: string, serviceDate: LocalDate): Run {
  const train = trains.find((t) => t.code === code);
  if (!train) throw new RangeError(`hai-van: train ${code} is not in the timetable`);
  if (!isOperating(train.operatingDays, serviceDate)) throw new RangeError(`hai-van: ${code} does not run on ${serviceDate}`);
  return { train, serviceDate };
}

/** The run of `code` that leaves `station` on VN date `day`, and when it is due out. */
function leaving(trains: Train[], code: string, station: string, day: LocalDate): Run & { departAt: Date } {
  const stop = trains.find((t) => t.code === code)?.stops.find((s) => s.stationCode === station);
  if (!stop || stop.depMin === null) throw new RangeError(`hai-van: ${code} does not leave ${station}`);
  const run = runOf(trains, code, addDays(day, -stop.dayOffset));
  return { ...run, departAt: toInstant(run.serviceDate, stop.dayOffset, stop.depMin) };
}

/** A run the closed line holds: `station` is where, null on the line. */
type Held = Run & { reachAt: Date; stopAt: Date; station: NetworkStation | null };

/**
 * The runs the line closed from `from` to `until` holds, except the `scripted`
 * ones, in the order they would pass the site on the timetable. One due out of
 * its last stop before the site in that time is held there, even if it would
 * get to the site later; one already past that stop and due at the site in that
 * time stops on the line at the last whole minute before it.
 *
 * Departures count from `from` up to but not including `until`: a train due out
 * at `until` leaves. A run that gets to the site exactly at `until` is still held.
 */
function queueAtSite(trains: Train[], line: NetworkStation[], from: Date, until: Date, scripted: Run[]): Held[] {
  const stationOf = new Map(line.map((s) => [s.code, s]));
  const isScripted = (train: Train, date: LocalDate) => scripted.some((r) => r.train.code === train.code && r.serviceDate === date);
  const held: Held[] = [];
  for (const train of trains) {
    for (const serviceDate of candidateServiceDates(train, from)) {
      if (isScripted(train, serviceDate)) continue;
      const reachAt = timeAtKm({ train, serviceDate, line, events: [] }, SITE_KM);
      if (!reachAt || reachAt < from) continue;
      const lastOut = train.stops
        .flatMap((s) => (s.depMin === null ? [] : [{ code: s.stationCode, at: toInstant(serviceDate, s.dayOffset, s.depMin) }]))
        .filter((s) => s.at < reachAt)
        .at(-1);
      const station = lastOut && lastOut.at >= from && lastOut.at < until ? (stationOf.get(lastOut.code) ?? null) : null;
      if (!station && reachAt > until) continue;
      const minuteBefore = (Math.ceil(reachAt.getTime() / MIN) - 1) * MIN;
      const stopAt = lastOut && station ? lastOut.at : new Date(Math.max(from.getTime(), minuteBefore));
      held.push({ train, serviceDate, reachAt, stopAt, station });
    }
  }
  return held.sort((a, b) => a.reachAt.getTime() - b.reachAt.getTime() || a.train.code.localeCompare(b.train.code));
}

/** One beat per instant: the demo clock steps from instant to instant. */
function mergeBeats(beats: Beat[]): Beat[] {
  const byTime = new Map<number, Beat>();
  for (const b of beats) {
    const same = byTime.get(b.at.getTime());
    byTime.set(
      b.at.getTime(),
      same
        ? {
            at: same.at,
            titleVi: `${same.titleVi}; ${b.titleVi}`,
            titleEn: `${same.titleEn}; ${b.titleEn}`,
            updates: [...(same.updates ?? []), ...(b.updates ?? [])],
            events: [...(same.events ?? []), ...(b.events ?? [])],
          }
        : b,
    );
  }
  return [...byTime.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
}

const floorMinute = (d: Date): number => Math.floor(d.getTime() / MIN) * MIN;

export function buildHaiVan({ trains, line, serviceDate, nonce }: ScenarioInput): Scenario {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(nonce)) throw new RangeError(`hai-van: invalid nonce ${JSON.stringify(nonce)}`);
  if (!isValidLocalDate(serviceDate)) throw new RangeError(`hai-van: invalid service date ${serviceDate}`);
  const epoch = `hai-van-${nonce}`;
  const rowId = (name: string) => `${epoch}-${name}`;

  const se1 = runOf(trains, 'SE1', serviceDate);
  const se1Input = (events: RunEvent[]): RunInput => ({ ...se1, line, events });
  const due = timeAtKm(se1Input([]), SITE_KM);
  if (!due) throw new RangeError(`hai-van: Km ${SITE_KM} is not on SE1's route`);
  const rain: RunEvent = {
    kind: 'delay',
    at: new Date(floorMinute(due) - RAIN_REPORT_BEFORE_DUE_MIN * MIN),
    delayMin: RAIN_DELAY_MIN,
  };
  const t0 = floorMinute(timeAtKm(se1Input([rain]), SITE_KM) as Date);
  const at = (min: number) => new Date(t0 + min * MIN);

  // Northbound runs on T0's day: SE4 left Đà Nẵng before T0, SE2 is due out after it.
  const day = vnToday(new Date(t0));
  const se4 = leaving(trains, 'SE4', 'DNA', day);
  const se2 = leaving(trains, 'SE2', 'DNA', day);

  const incident: IncidentInput = {
    id: rowId('tree'),
    kind: 'fallen_tree',
    km: SITE_KM,
    kmEnd: null,
    titleVi: 'Cây đổ chắn đường',
    titleEn: 'Fallen tree blocking the line',
    placeVi: 'đèo Hải Vân',
    placeEn: 'Hải Vân pass',
    announcedAt: at(0),
    scenarioId: epoch,
  };
  const update = (name: string, when: Date, stage: IncidentStage, vi: string, en: string, clear: Date | null): IncidentUpdateInput => ({
    id: rowId(name),
    incidentId: incident.id,
    at: new Date(when),
    stage,
    messageVi: vi,
    messageEn: en,
    expectedClearAt: clear,
  });
  const report = (name: string, run: Run, e: RunEvent): RunEventInput => ({
    id: rowId(name),
    trainCode: run.train.code,
    serviceDate: run.serviceDate,
    at: new Date(e.at),
    kind: e.kind,
    delayMin: e.kind === 'delay' ? e.delayMin : null,
    incidentId: e.kind === 'stop' ? e.incidentId : null,
    expectedResumeAt: e.kind === 'stop' ? e.expectedResumeAt : null,
    scenarioId: epoch,
  });
  const stop = (when: Date): RunEvent => ({ kind: 'stop', at: when, incidentId: incident.id, expectedResumeAt: null });
  const resume = (when: Date): RunEvent => ({ kind: 'resume', at: when });

  const se1Stop = stop(at(0));
  const se1Resume = resume(at(AFTER.se1Resumes));
  // The delay SE1's resumed notice tells, from the engine; the later report stays under the gate.
  const resumedDelay = runState(se1Input([rain, se1Stop, se1Resume]), se1Resume.at).delayMin;
  const madeUp: RunEvent = { kind: 'delay', at: at(AFTER.se1MakesUp), delayMin: resumedDelay - MADE_UP_MIN };
  const pushedBack = AFTER.clearRevised - AFTER.clearFirst;

  const queue = queueAtSite(trains, line, at(0), at(AFTER.reopened), [se1, se4, se2]);
  const queueBeats = queue.flatMap((run, i): Beat[] => {
    const { code } = run.train;
    const { stopAt, station } = run;
    const resumeAt = at(AFTER.queueResumes + i * QUEUE_GAP_MIN);
    return [
      {
        at: stopAt,
        titleVi: station ? `${code} bị giữ ở ga ${station.nameVi}` : `${code} dừng giữa đường`,
        titleEn: station ? `${code} held at ${station.nameEn}` : `${code} stops on the line`,
        events: [report(`${code.toLowerCase()}-stop`, run, stop(stopAt))],
      },
      {
        at: resumeAt,
        titleVi: station ? `${code} rời ga ${station.nameVi}` : `${code} chạy lại`,
        titleEn: station ? `${code} leaves ${station.nameEn}` : `${code} moves again`,
        events: [report(`${code.toLowerCase()}-resume`, run, resume(resumeAt))],
      },
    ];
  });

  const beats = mergeBeats([
    {
      at: rain.at,
      titleVi: `Mưa lớn: SE1 chậm ${RAIN_DELAY_MIN} phút`,
      titleEn: `Heavy rain: SE1 ${RAIN_DELAY_MIN} min late`,
      events: [report('se1-rain', se1, rain)],
    },
    {
      at: at(0),
      titleVi: 'Cây đổ trên đèo Hải Vân, SE1 dừng',
      titleEn: 'Fallen tree on the Hải Vân pass, SE1 stops',
      updates: [
        update(
          'announced',
          at(0),
          'announced',
          'Mưa lớn làm cây đổ chắn ngang đường sắt. Các tàu qua khu vực tạm dừng.',
          'Heavy rain brought a tree down across the track. Trains in the area are stopped.',
          null,
        ),
      ],
      events: [report('se1-stop', se1, se1Stop)],
    },
    {
      at: at(AFTER.se4Stops),
      titleVi: 'SE4 dừng giữa đường',
      titleEn: 'SE4 stops on the line',
      events: [report('se4-stop', se4, stop(at(AFTER.se4Stops)))],
    },
    {
      at: at(AFTER.handling),
      titleVi: 'Đang khắc phục, có giờ dự kiến thông tuyến',
      titleEn: 'Being handled, reopening time estimated',
      updates: [
        update(
          'handling',
          at(AFTER.handling),
          'handling',
          'Đội cầu đường đang cưa và dọn cây.',
          'Track crews are cutting up and clearing the tree.',
          at(AFTER.clearFirst),
        ),
      ],
    },
    {
      at: se2.departAt,
      titleVi: 'SE2 bị giữ ở ga Đà Nẵng',
      titleEn: 'SE2 held at Da Nang',
      events: [report('se2-hold', se2, stop(se2.departAt))],
    },
    {
      at: at(AFTER.revised),
      titleVi: `Giờ thông tuyến dự kiến lùi ${pushedBack} phút`,
      titleEn: `Reopening estimate pushed back ${pushedBack} min`,
      updates: [
        update(
          'revised',
          at(AFTER.revised),
          'handling',
          'Mưa vẫn lớn, việc dọn cây chậm hơn dự kiến.',
          'The rain is still heavy and clearing is taking longer than expected.',
          at(AFTER.clearRevised),
        ),
      ],
    },
    {
      at: at(AFTER.reopened),
      titleVi: 'Đã thông tuyến',
      titleEn: 'Line reopened',
      updates: [
        update(
          'reopened',
          at(AFTER.reopened),
          'reopened',
          'Đã dọn xong cây, tàu qua đèo với tốc độ hạn chế.',
          'The tree is cleared; trains cross the pass at reduced speed.',
          null,
        ),
      ],
    },
    { at: se1Resume.at, titleVi: 'SE1 chạy lại', titleEn: 'SE1 moves again', events: [report('se1-resume', se1, se1Resume)] },
    {
      at: at(AFTER.se4Resumes),
      titleVi: 'SE4 chạy lại',
      titleEn: 'SE4 moves again',
      events: [report('se4-resume', se4, resume(at(AFTER.se4Resumes)))],
    },
    {
      at: at(AFTER.se2Resumes),
      titleVi: 'SE2 rời ga Đà Nẵng',
      titleEn: 'SE2 leaves Da Nang',
      events: [report('se2-resume', se2, resume(at(AFTER.se2Resumes)))],
    },
    {
      at: madeUp.at,
      titleVi: `SE1 gỡ lại ${MADE_UP_MIN} phút (dưới ngưỡng, không thông báo)`,
      titleEn: `SE1 makes up ${MADE_UP_MIN} min (below the threshold, no notice)`,
      events: [report('se1-made-up', se1, madeUp)],
    },
    {
      at: at(AFTER.normal),
      titleVi: 'Chạy tàu bình thường',
      titleEn: 'Normal operations',
      updates: [
        update(
          'normal',
          at(AFTER.normal),
          'normal',
          'Tốc độ qua đèo đã trở lại bình thường; một số tàu vẫn còn chậm.',
          'Speed on the pass is back to normal; some trains are still running late.',
          null,
        ),
      ],
    },
    ...queueBeats,
  ]);
  const first = Math.min(...beats.map((b) => b.at.getTime()));

  return {
    id: 'hai-van',
    epoch,
    clockStart: new Date(first - CLOCK_LEAD_MIN * MIN),
    steps: beats.map((b) => ({ at: new Date(b.at), titleVi: b.titleVi, titleEn: b.titleEn })),
    incidents: [incident],
    updates: beats.flatMap((b) => b.updates ?? []),
    events: beats.flatMap((b) => b.events ?? []),
  };
}
