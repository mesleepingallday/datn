import type { Journey, Train } from './schedule';
import { addDays, isOperating, toInstant, type LocalDate } from './time';

const MS_PER_MINUTE = 60 * 1000;

/**
 * All single-train journeys from `fromCode` to `toCode` boarding on
 * `boardingDate`, sorted by departure.
 *
 * The date is resolved at the boarding station: a train whose `from` stop is
 * at `dayOffset` d left its origin on `boardingDate - d`, and that service
 * date is what `operatingDays` is checked against.
 */
export function searchJourneys(
  trains: Train[],
  fromCode: string,
  toCode: string,
  boardingDate: LocalDate,
): Journey[] {
  if (fromCode === toCode) return [];

  const journeys: Journey[] = [];
  for (const train of trains) {
    const from = train.stops.find((s) => s.stationCode === fromCode);
    const to = train.stops.find((s) => s.stationCode === toCode);
    if (!from || !to || from.seq >= to.seq) continue;
    if (from.depMin === null || to.arrMin === null) continue;

    const serviceDate = addDays(boardingDate, -from.dayOffset);
    if (!isOperating(train.operatingDays, serviceDate)) continue;

    const departAt = toInstant(serviceDate, from.dayOffset, from.depMin);
    const arriveAt = toInstant(serviceDate, to.dayOffset, to.arrMin);
    journeys.push({
      trainCode: train.code,
      serviceDate,
      from,
      to,
      departAt,
      arriveAt,
      durationMin: Math.round((arriveAt.getTime() - departAt.getTime()) / MS_PER_MINUTE),
      distanceKm: to.km - from.km,
      intermediateStops: train.stops.filter((s) => s.seq > from.seq && s.seq < to.seq).length,
    });
  }

  return journeys.sort((a, b) => a.departAt.getTime() - b.departAt.getTime());
}
