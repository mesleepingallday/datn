import { describe, expect, it } from 'vitest';
import { createFareSource } from '../src/fares/source';
import { fakeFetch, fixture } from './fares-fixtures';

const source = (text: string) => createFareSource(fakeFetch(() => text));

describe('trains', () => {
  it('asks the list of one boarding date, only on the fare host', async () => {
    const fetchText = fakeFetch(() => fixture('tau-2027-01-15-HNO-LCA'));
    await createFareSource(fetchText).trains('2027-01-15', 'HNO', 'LCA');
    expect(fetchText.calls.map((c) => [c.url.href, c.hosts])).toEqual([
      ['https://k.vnticketonline.vn/api/GTGV/LoadDmTau?ngayDi=2027-01-15&maGaDi=HNO&maGaDen=LCA', ['k.vnticketonline.vn']],
    ]);
  });

  it('encodes parameters', async () => {
    const fetchText = fakeFetch(() => '[]');
    await createFareSource(fetchText).trains('2027-01-15', 'A&B', 'C D');
    expect(fetchText.calls[0]!.url.searchParams.get('maGaDi')).toBe('A&B');
    expect(fetchText.calls[0]!.url.searchParams.get('maGaDen')).toBe('C D');
  });

  it('keeps the service date apart from the boarding date', async () => {
    const trains = await source(fixture('tau-2027-01-15-HUE-SGO')).trains('2027-01-15', 'HUE', 'SGO');
    expect(trains[0]).toEqual({
      id: 185489,
      trainCode: 'SE9',
      serviceDate: '2027-01-14',
      departLocal: '2027-01-15 03:12',
      arriveLocal: '2027-01-16 03:26',
    });
  });

  it('gives an empty list as it is', async () => {
    expect(await source(fixture('tau-2026-12-01-HNO-DNA')).trains('2026-12-01', 'HNO', 'DNA')).toEqual([]);
  });

  it('rejects an answer of another shape', async () => {
    for (const text of ['<html>', '{}', '[{"Id":1}]']) {
      await expect(source(text).trains('2027-01-15', 'HNO', 'LCA'), text).rejects.toThrow();
    }
  });
});

describe('fares', () => {
  it('asks one train for the boarding station', async () => {
    const fetchText = fakeFetch(() => fixture('one-50764'));
    const rows = await createFareSource(fetchText).fares(50764, 'HNO');
    expect(fetchText.calls.map((c) => [c.url.href, c.hosts])).toEqual([
      ['https://k.vnticketonline.vn/api/GTGV/LoadOneTau?tauId=50764&maGaDi=HNO', ['k.vnticketonline.vn']],
    ]);
    expect(rows).toHaveLength(15);
    expect(rows[0]).toEqual({ name: 'Tầng 1, khoang có 4 giường', priceThousand: 510 });
  });

  it('has no rows for a train without fares', async () => {
    expect(await source(fixture('one-60688')).fares(60688, 'HNO')).toEqual([]);
    expect(await source('{"BangGiaVes":null}').fares(1, 'HNO')).toEqual([]);
  });

  it('rejects an answer of another shape', async () => {
    for (const text of ['[]', '{}', '{"BangGiaVes":[{"GiaVe":1}]}']) {
      await expect(source(text).fares(1, 'HNO'), text).rejects.toThrow();
    }
  });
});
