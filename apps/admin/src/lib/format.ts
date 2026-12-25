import { formatVnLocal } from '@vr/core';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** `['09:12', '24/12/2026']`, in Vietnam. */
function vnParts(at: Date): [time: string, date: string] {
  const local = formatVnLocal(at); // YYYY-MM-DD HH:mm
  return [local.slice(11), local.slice(0, 10).split('-').reverse().join('/')];
}

/** What was typed or pasted, on one line: the API refuses control characters, such as line breaks and tabs. */
export const oneLine = (text: string): string => text.replace(/\p{Cc}+/gu, ' ').trim();

/** How long ago, up to a week; then the date. */
export function ago(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  const ms = now.getTime() - at.getTime();
  if (ms < -HOUR || ms >= 7 * DAY) return vnParts(at)[1];
  if (ms < MINUTE) return 'vừa xong'; // also a little ahead: the server's clock may differ
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} phút trước`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} giờ trước`;
  return `${Math.floor(ms / DAY)} ngày trước`;
}

/** `09:12 24/12/2026` */
export const dateTime = (iso: string): string => vnParts(new Date(iso)).join(' ');
