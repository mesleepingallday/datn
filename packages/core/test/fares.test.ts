import { describe, expect, it } from 'vitest';
import { groupFares, seatPlace } from '../src/fares';

describe('seatPlace', () => {
  it('reads berths, tier and seats from the class name', () => {
    expect(seatPlace('Tầng 1, khoang có 4 giường')).toEqual({ kind: 'berth', berths: 4, tier: 1 });
    expect(seatPlace('Tầng 3, khoang có 6 giường')).toEqual({ kind: 'berth', berths: 6, tier: 3 });
    expect(seatPlace('Khoang có 2 giường')).toEqual({ kind: 'berth', berths: 2, tier: null });
    expect(seatPlace('Khoang có 2 giường VIP')).toEqual({ kind: 'berth', berths: 2, tier: null });
    expect(seatPlace('Ngồi mềm')).toEqual({ kind: 'seat' });
  });

  it('is null for a name it does not know', () => {
    for (const name of ['Ghế phụ', 'Khoang có 3 giường', 'Tầng 4, khoang có 6 giường', '']) {
      expect(seatPlace(name), name).toBeNull();
    }
  });
});

describe('groupFares', () => {
  it('joins rows of one name into a lowest and a highest fare in dong', () => {
    const rows = [
      { name: 'Ngồi mềm', priceThousand: 869 },
      { name: ' Ngồi mềm ', priceThousand: 849 },
      { name: 'Khoang có 2 giường', priceThousand: 2247 },
    ];
    expect(groupFares(rows)).toEqual([
      { name: 'Ngồi mềm', place: { kind: 'seat' }, minVnd: 849_000, maxVnd: 869_000 },
      { name: 'Khoang có 2 giường', place: { kind: 'berth', berths: 2, tier: null }, minVnd: 2_247_000, maxVnd: 2_247_000 },
    ]);
  });

  it('sorts by lowest fare, then name, and keeps unknown classes', () => {
    const rows = [
      { name: 'B', priceThousand: 500 },
      { name: 'C', priceThousand: 400 },
      { name: 'A', priceThousand: 500 },
    ];
    expect(groupFares(rows).map((c) => [c.name, c.place])).toEqual([
      ['C', null],
      ['A', null],
      ['B', null],
    ]);
  });

  it('ignores prices that are not positive integers', () => {
    const bad = [0, -5, 1.5, NaN].map((priceThousand) => ({ name: 'Ngồi mềm', priceThousand }));
    expect(groupFares(bad)).toEqual([]);
    expect(groupFares([...bad, { name: 'Ngồi mềm', priceThousand: 700 }])).toEqual([
      { name: 'Ngồi mềm', place: { kind: 'seat' }, minVnd: 700_000, maxVnd: 700_000 },
    ]);
  });
});
