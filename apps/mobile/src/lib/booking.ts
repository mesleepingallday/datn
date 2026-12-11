import type { LocalDate } from '@vr/core';
import { addDays } from './dates';

/** The official ticket site; mirrors `BOOKING_URL` in apps/api/src/assistant/tools.ts. */
export const BOOKING_URL = 'https://dsvn.vn';

export type BookingTrip = {
  code: string;
  fromName: string;
  toName: string;
  /** `DD/MM`: the day you board, or null without a service date. */
  date: string | null;
};

/** What to choose on dsvn.vn: the boarding date is the service date plus the boarding stop's day offset. */
export function bookingTrip(input: {
  code: string;
  fromName: string;
  toName: string;
  service?: LocalDate;
  boardDayOffset: number;
}): BookingTrip {
  let date: string | null = null;
  if (input.service) {
    const [, m, d] = addDays(input.service, input.boardDayOffset).split('-');
    date = `${d}/${m}`;
  }
  return { code: input.code, fromName: input.fromName, toName: input.toName, date };
}
