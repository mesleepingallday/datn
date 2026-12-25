import { describe, expect, it } from 'vitest';
import { captureNetwork } from '../src/network-api';

const gas = [
  { maGa: 'HNO', tenGa: 'Hà Nội', km: 0 },
  { maGa: 'GLA', tenGa: 'Gia Lâm', km: 5 },
];
const stop = (tenGa: string, km: number, gio: string) => ({
  tenGa,
  km,
  ngayDi: '2026-12-24T00:00:00',
  gioDi: gio,
  gioDen: gio,
});
const gioTaus = [stop('Hà Nội', 0, '18:00:00'), stop('Gia Lâm', 5, '18:20:00')];

/** GL1 every day on line 2; `broken` answers replace the good ones, in order. */
function fakeApi(broken: Record<string, (() => Response)[]> = {}) {
  const paths: string[] = [];
  const fetchFn = (async (input: string) => {
    const path = input.replace('https://giotaugiave.dsvn.vn/api', '');
    paths.push(path);
    const fault = Object.entries(broken).find(([k]) => path.startsWith(k))?.[1].shift();
    if (fault) return fault();
    if (path.endsWith('/gas')) return Response.json(gas);
    if (path.startsWith('/giotaus')) return Response.json(gioTaus);
    const listed = path.includes('maTuyen=2&chieu=1&option=2');
    return Response.json(listed ? [{ paTau: 9070, macTau: 'GL1' }] : []);
  }) as unknown as typeof fetch;
  return { paths, deps: { fetchFn, sleep: async () => {} } };
}
const error = () => new Response('busy', { status: 503 });

describe('captureNetwork', () => {
  it('asks for the stations once per train and for the times once per day', async () => {
    const { paths, deps } = fakeApi();
    const days = await captureNetwork('2026-12-24', 2, deps);
    expect(days.map((d) => d.date)).toEqual(['2026-12-24', '2026-12-25']);
    expect(days[0]!.lists).toHaveLength(36);
    expect(days[1]!.trains).toEqual([{ paTau: 9070, macTau: 'GL1', gas, gioTaus }]);
    expect(paths.filter((p) => p.endsWith('/gas'))).toEqual(['/mactaus/9070/gas']);
    expect(paths.filter((p) => p.startsWith('/giotaus'))).toEqual([
      '/giotaus?paTau=9070&fromKm=0&toKm=5&ngayDi=2026-12-24',
      '/giotaus?paTau=9070&fromKm=0&toKm=5&ngayDi=2026-12-25',
    ]);
  });

  it('retries a failed request', async () => {
    const { deps } = fakeApi({ '/giotaus': [error, error] });
    expect((await captureNetwork('2026-12-24', 1, deps))[0]!.trains).toHaveLength(1);
  });

  it('gives up after three failures, on errors and on answers of another shape', async () => {
    const errors = fakeApi({ '/giotaus': [error, error, error] });
    await expect(captureNetwork('2026-12-24', 1, errors.deps)).rejects.toThrow('HTTP 503');
    const empty = () => Response.json([]);
    const noTimes = fakeApi({ '/giotaus': [empty, empty, empty] });
    await expect(captureNetwork('2026-12-24', 1, noTimes.deps)).rejects.toThrow('/giotaus');
  });

  it('refuses a day without trains', async () => {
    const fetchFn = (async () => Response.json([])) as unknown as typeof fetch;
    await expect(captureNetwork('2027-06-01', 1, { fetchFn, sleep: async () => {} })).rejects.toThrow('2027-06-01');
  });
});
