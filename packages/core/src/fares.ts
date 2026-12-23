import type { Iso } from './live-types';
import type { LocalDate } from './time';

export type SeatPlace = { kind: 'seat' } | { kind: 'berth'; berths: 2 | 4 | 6; tier: 1 | 2 | 3 | null };
export type FareClass = { name: string; place: SeatPlace | null; minVnd: number; maxVnd: number };
export type FareTrainDto = {
  trainCode: string;
  serviceDate: LocalDate;
  departLocal: string; // 'YYYY-MM-DD HH:mm', VN wall clock
  arriveLocal: string;
  classes: FareClass[] | null; // null: could not be loaded. []: none published
};
export type FaresDto = { from: string; to: string; date: LocalDate; source: 'k.vnticketonline.vn'; fetchedAt: Iso; trains: FareTrainDto[] };

const BERTH = /^(?:Tầng ([123]), k|K)hoang có ([246]) giường(?: VIP)?$/;

/** What a class name says about the place; null when the name is not one we know. */
export function seatPlace(name: string): SeatPlace | null {
  if (name === 'Ngồi mềm') return { kind: 'seat' };
  const berth = BERTH.exec(name);
  if (!berth) return null;
  return { kind: 'berth', berths: Number(berth[2]) as 2 | 4 | 6, tier: berth[1] ? (Number(berth[1]) as 1 | 2 | 3) : null };
}

/** One class per name: the source lists several codes of one name at different prices. */
export function groupFares(rows: readonly { name: string; priceThousand: number }[]): FareClass[] {
  const classes = new Map<string, FareClass>();
  for (const row of rows) {
    if (!Number.isInteger(row.priceThousand) || row.priceThousand <= 0) continue;
    const name = row.name.trim();
    const vnd = row.priceThousand * 1000;
    const known = classes.get(name);
    if (known) {
      known.minVnd = Math.min(known.minVnd, vnd);
      known.maxVnd = Math.max(known.maxVnd, vnd);
    } else {
      classes.set(name, { name, place: seatPlace(name), minVnd: vnd, maxVnd: vnd });
    }
  }
  return [...classes.values()].sort((a, b) => a.minVnd - b.minVnd || a.name.localeCompare(b.name, 'vi'));
}
