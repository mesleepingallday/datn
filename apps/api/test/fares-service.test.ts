import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFaresService } from '../src/fares/service';
import { createFareSource, type FareSource, type SourceTrain } from '../src/fares/source';
import { fakeFetch, fixture } from './fares-fixtures';

const HOUR = 3_600_000;
let t: number;
const now = () => new Date(t);
const advance = (ms: number) => (t += ms);
beforeEach(() => {
  t = Date.parse('2027-01-10T09:00:00+07:00');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const train = (id: number): SourceTrain => ({
  id,
  trainCode: `SE${id}`,
  serviceDate: '2027-01-15',
  departLocal: '2027-01-15 06:00',
  arriveLocal: '2027-01-15 22:00',
});
const row = { name: 'Ngồi mềm', priceThousand: 700 };

const stub = (over: Partial<FareSource> = {}) => ({
  trains: vi.fn(over.trains ?? (async () => [train(1)])),
  fares: vi.fn(over.fares ?? (async () => [row])),
});

/** A source whose calls wait until released, counting how many are open at once. */
function gated(trains: SourceTrain[]) {
  const open: (() => void)[] = [];
  const count = { open: 0, most: 0 };
  const hold = <T>(value: T) => {
    count.most = Math.max(count.most, ++count.open);
    return new Promise<T>((resolve) =>
      open.push(() => {
        count.open--;
        resolve(value);
      }),
    );
  };
  const source = stub({ trains: () => hold(trains), fares: () => hold([row]) });
  const drain = async () => {
    do {
      open.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    } while (open.length);
  };
  return { source, count, drain };
}

describe('fares', () => {
  it('answers each train with its classes, grouped', async () => {
    const source = createFareSource(
      fakeFetch((url) =>
        url.pathname.endsWith('LoadDmTau')
          ? fixture('tau-2027-01-15-HNO-LCA')
          : fixture(url.searchParams.get('tauId') === '60688' ? 'one-60688' : 'one-50764'),
      ),
    );
    const dto = await createFaresService({ source, now }).fares('HNO', 'LCA', '2027-01-15');
    expect(dto).toMatchObject({ from: 'HNO', to: 'LCA', date: '2027-01-15', source: 'k.vnticketonline.vn', fetchedAt: now().toISOString() });
    expect(dto.trains.map((x) => x.trainCode)).toEqual(['SP3', 'SP15', 'SP7']);
    expect(dto.trains[1]!.classes).toEqual([]);
    expect(dto.trains[0]).not.toHaveProperty('id');
    // Four codes share this name in the saved answer, at 510 to 1020 thousand.
    expect(dto.trains[0]!.classes).toContainEqual({
      name: 'Tầng 1, khoang có 4 giường',
      place: { kind: 'berth', berths: 4, tier: 1 },
      minVnd: 510_000,
      maxVnd: 1_020_000,
    });
  });

  it('answers without calling the source before today (VN) or more than 180 days ahead', async () => {
    t = Date.parse('2027-01-10T00:30:00+07:00'); // still 9 January in UTC
    const source = stub();
    const service = createFaresService({ source, now });
    for (const date of ['2027-01-09', '2027-07-10']) {
      expect((await service.fares('HNO', 'SGO', date)).trains, date).toEqual([]);
    }
    expect(source.trains).not.toHaveBeenCalled();
    for (const date of ['2027-01-10', '2027-07-09']) {
      expect((await service.fares('HNO', 'SGO', date)).trains, date).toHaveLength(1);
    }
  });

  it('gives null classes for a train whose fares fail, and fails when the list does', async () => {
    const source = stub({
      trains: async () => [train(1), train(2)],
      fares: async (id) => {
        if (id === 1) throw new Error('boom');
        return [row];
      },
    });
    const dto = await createFaresService({ source, now }).fares('HNO', 'SGO', '2027-01-15');
    expect(dto.trains.map((x) => x.classes?.length ?? null)).toEqual([null, 1]);

    const down = stub({
      trains: async () => {
        throw new Error('down');
      },
    });
    const service = createFaresService({ source: down, now });
    await expect(service.fares('HNO', 'SGO', '2027-01-15')).rejects.toThrow('down');
    await expect(service.fares('HNO', 'SGO', '2027-01-15')).rejects.toThrow('down');
    expect(down.trains).toHaveBeenCalledTimes(2);
  });
});

describe('cache', () => {
  it('keeps a result for 6 hours', async () => {
    const source = stub();
    const service = createFaresService({ source, now });
    const first = await service.fares('HNO', 'SGO', '2027-01-15');
    advance(6 * HOUR - 1);
    expect(await service.fares('HNO', 'SGO', '2027-01-15')).toBe(first);
    advance(1);
    expect((await service.fares('HNO', 'SGO', '2027-01-15')).fetchedAt).toBe(now().toISOString());
    expect(source.trains).toHaveBeenCalledTimes(2);
  });

  it('keeps a result with a missing train for 5 minutes only', async () => {
    const source = stub({
      fares: async () => {
        throw new Error('boom');
      },
    });
    const service = createFaresService({ source, now });
    await service.fares('HNO', 'SGO', '2027-01-15');
    advance(5 * 60_000 - 1);
    await service.fares('HNO', 'SGO', '2027-01-15');
    expect(source.trains).toHaveBeenCalledTimes(1);
    advance(1);
    await service.fares('HNO', 'SGO', '2027-01-15');
    expect(source.trains).toHaveBeenCalledTimes(2);
  });

  it('holds 200 results and drops the oldest', async () => {
    const source = stub({ trains: async () => [] });
    const service = createFaresService({ source, now });
    for (let i = 0; i <= 200; i++) await service.fares(`S${i}`, 'SGO', '2027-01-15');
    await service.fares('S1', 'SGO', '2027-01-15');
    expect(source.trains).toHaveBeenCalledTimes(201);
    await service.fares('S0', 'SGO', '2027-01-15');
    expect(source.trains).toHaveBeenCalledTimes(202);
  });

  it('shares one load between identical requests in flight', async () => {
    const { source, drain } = gated([train(1)]);
    const service = createFaresService({ source, now });
    const both = Promise.all([service.fares('HNO', 'SGO', '2027-01-15'), service.fares('HNO', 'SGO', '2027-01-15')]);
    await drain();
    const [a, b] = await both;
    expect(a).toBe(b);
    expect(source.trains).toHaveBeenCalledTimes(1);
    expect(source.fares).toHaveBeenCalledTimes(1);
  });
});

describe('limits on the source', () => {
  it('has at most 2 calls open across all requests', async () => {
    const { source, count, drain } = gated([train(1), train(2), train(3)]);
    const service = createFaresService({ source, now });
    const all = Promise.all(['HNO', 'VIN', 'HUE', 'DNA'].map((from) => service.fares(from, 'SGO', '2027-01-15')));
    await drain();
    expect((await all).map((d) => d.trains.length)).toEqual([3, 3, 3, 3]);
    expect(count.most).toBe(2);
    expect(source.fares).toHaveBeenCalledTimes(12);
  });

  it('refuses a request when 60 calls already wait, and takes it again later', async () => {
    const { source, drain } = gated([]);
    const service = createFaresService({ source, now });
    const ask = (i: number) => service.fares(`S${i}`, 'SGO', '2027-01-15');
    const taken = Array.from({ length: 62 }, (_, i) => ask(i));
    await expect(ask(62)).rejects.toMatchObject({ status: 503, code: 'FARES_BUSY' });
    await drain();
    await expect(Promise.all(taken)).resolves.toHaveLength(62);
    const again = ask(62);
    await drain();
    await expect(again).resolves.toMatchObject({ from: 'S62' });
  });

  it('refuses the whole request when its train calls overflow, instead of a train without fares', async () => {
    const { source, drain } = gated(Array.from({ length: 63 }, (_, i) => train(i)));
    const request = createFaresService({ source, now }).fares('HNO', 'SGO', '2027-01-15');
    const refused = expect(request).rejects.toMatchObject({ code: 'FARES_BUSY' });
    await drain();
    await refused;
  });
});
