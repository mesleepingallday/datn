import type { LocalDate, NetworkLineDto } from '@vr/core';

/**
 * The date of the timetable that the trains on the map come from: that of the chosen line, or for
 * every line (null) the oldest one known. Null when it is not known.
 */
export function timetableDateOf(lines: readonly Pick<NetworkLineDto, 'id' | 'timetableDate'>[], line: string | null): LocalDate | null {
  if (line !== null) return lines.find((l) => l.id === line)?.timetableDate ?? null;
  return lines.reduce<LocalDate | null>((oldest, { timetableDate: d }) => (d && (!oldest || d < oldest) ? d : oldest), null);
}
