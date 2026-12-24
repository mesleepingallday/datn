import type { LocalDate } from './time';

/** A station as stored in the dataset. */
export type Station = {
  code: string;
  nameVi: string;
  nameEn: string;
  province: string;
  lat: number;
  lng: number;
  facilities: string[];
  aliases: string[];
};

/**
 * One stop of a train's timetable. Times are `dayOffset` + minutes past VN
 * local midnight, relative to the train's service date (its origin date).
 * `arrMin` is null at the origin; `depMin` is null at the terminus. Intermediate
 * stops may have a null `arrMin` (the source publishes departures only).
 */
export type Stop = {
  stationCode: string;
  seq: number;
  dayOffset: number;
  arrMin: number | null;
  depMin: number | null;
  km: number;
};

/** A train service. `operatingDays` is a 7-bit mask, bit 0 = Monday. */
export type Train = {
  code: string;
  nameVi: string;
  nameEn: string;
  /** The rail line it runs on. */
  lineId: string;
  operatingDays: number;
  stops: Stop[];
};

/** One way to ride a single train from one station to another. */
export type Journey = {
  trainCode: string;
  /** The date the train left its origin. */
  serviceDate: LocalDate;
  /** The VN date the train leaves `from` (serviceDate + from.dayOffset). */
  boardingDate: LocalDate;
  from: Stop;
  to: Stop;
  departAt: Date;
  arriveAt: Date;
  /** `departAt` as VN wall-clock time, `YYYY-MM-DD HH:mm`. */
  departLocal: string;
  /** `arriveAt` as VN wall-clock time, `YYYY-MM-DD HH:mm`. */
  arriveLocal: string;
  /** True when `to` has no published arrival and `arriveAt` uses its departure time. */
  arrivalIsEstimate: boolean;
  durationMin: number;
  distanceKm: number;
  /** Stops strictly between `from` and `to`. */
  intermediateStops: number;
};
