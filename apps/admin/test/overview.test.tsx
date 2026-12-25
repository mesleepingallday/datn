import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AdminOverviewDto, AttentionDto, OverviewPart } from '@vr/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { entry, open, serve, type Routes } from './server';

const HOUR = 3_600_000;
const before = (ms: number) => new Date(Date.now() - ms).toISOString();

const overview = (over: Partial<AdminOverviewDto> = {}): AdminOverviewDto => ({
  attention: [],
  live: { onLine: 12, delayed: 2, stopped: 1, incidents: 3 },
  sources: [{ id: 'giotaugiave', name: 'Giờ tàu, giá vé (ĐSVN)', enabled: true, lastSuccessAt: before(2 * HOUR) }],
  recent: [entry()],
  unreadable: [],
  ...over,
});

async function show(over: Partial<AdminOverviewDto> = {}) {
  const routes: Routes = { 'GET /overview': { body: overview(over) } };
  const requests = serve(routes);
  const user = open('/');
  await screen.findByRole('heading', { name: /^Cần xử lý/ });
  return { routes, requests, user };
}
const section = (name: string | RegExp) => within(screen.getByRole('region', { name }));

afterEach(() => {
  vi.useRealTimers();
});

describe('what needs attention', () => {
  const KINDS: [AttentionDto, RegExp[]][] = [
    [{ kind: 'no_timetable' }, [/Chưa có giờ tàu/, /pnpm db:seed/]],
    [
      { kind: 'demo_clock', demoNow: '2026-12-10T23:30:00Z', since: '2026-12-24T02:00:00Z' },
      [/hành khách đang thấy giờ demo/, /06:30 11\/12\/2026/, /09:00 24\/12\/2026/, /pnpm demo reset.*OPS_KEY/],
    ],
    [
      { kind: 'source_failing', sourceId: 'giotaugiave', name: 'Nguồn A', failures: 5, lastError: 'HTTP 503', lastAttemptAt: before(HOUR) },
      [/Nguồn A.*5 lần liên tiếp/, /HTTP 503/, /1 giờ trước/, /pnpm ingest status.*OPS_KEY/],
    ],
    [{ kind: 'source_stale', sourceId: 'giotaugiave', name: 'Nguồn B', lastSuccessAt: before(48 * HOUR) }, [/Nguồn B.*đã cũ/, /2 ngày trước/, /pnpm ingest status.*OPS_KEY/]],
    [{ kind: 'timetable_rejected', reason: 'too_few_trains', lastSeenAt: before(3 * HOUR) }, [/Giờ tàu mới.*không dùng được/, /quá ít tàu/, /3 giờ trước/, /pnpm ingest status.*OPS_KEY/]],
  ];

  it.each(KINDS.map(([item, texts]) => [item.kind, item, texts] as const))('%s has its sentence, detail and command', async (_, item, texts) => {
    await show({ attention: [item] });
    const rows = section('Cần xử lý (1)').getAllByRole('listitem');
    expect(rows.length).toBe(1);
    for (const text of texts) expect(rows[0]!.textContent).toMatch(text);
    expect(rows[0]!.querySelector('code')).toBeTruthy();
    expect(screen.queryByText('Không có việc cần xử lý.')).toBeNull();
  });

  it('counts them all', async () => {
    await show({ attention: KINDS.map(([item]) => item) });
    expect(section('Cần xử lý (5)').getAllByRole('listitem').length).toBe(5);
  });

  it('says that there is nothing', async () => {
    await show();
    expect(section('Cần xử lý').getByText('Không có việc cần xử lý.')).toBeTruthy();
  });

  it('does not say so while a part could not be read, and names the part', async () => {
    await show({ unreadable: ['trains', 'timetable'] });
    const row = section('Cần xử lý (1)').getByRole('listitem');
    expect(row.textContent).toMatch(/Không đọc được danh sách tàu và phiên bản giờ tàu/);
    expect(screen.queryByText('Không có việc cần xử lý.')).toBeNull();
  });
});

describe('the rest of the overview', () => {
  it('has the figures of what is running', async () => {
    await show();
    expect(section('Đang chạy').getAllByRole('listitem').map((li) => li.textContent)).toEqual(['12 tàu trên đường', '2 chậm', '1 đang dừng', '3 sự cố']);
  });

  it('says that what is running could not be read', async () => {
    await show({ live: null, unreadable: ['live'] });
    expect(section('Đang chạy').getByText('Không đọc được.')).toBeTruthy();
  });

  it.each<[string, Partial<AdminOverviewDto['sources'][number]>, OverviewPart[], RegExp, RegExp]>([
    ['fetched', {}, [], /lấy được 2 giờ trước/, /tắt|Không đọc/],
    ['never fetched', { lastSuccessAt: null }, [], /chưa lấy được lần nào/, /tắt|Không đọc/],
    ['off', { enabled: false, lastSuccessAt: null }, [], /đang tắt/, /chưa lấy được/],
    ['unread', { lastSuccessAt: null }, ['sources'], /không đọc được/, /chưa lấy được/],
  ])('says that a source is %s', async (_, source, unreadable, text, not) => {
    await show({ sources: [{ ...overview().sources[0]!, ...source }], unreadable });
    const row = section('Dữ liệu').getByRole('listitem').textContent!;
    expect(row).toContain('Giờ tàu, giá vé (ĐSVN)');
    expect(row).toMatch(text);
    expect(row).not.toMatch(not);
  });

  it('has the latest actions and a link to the log', async () => {
    const { user } = await show();
    const recent = section('Thao tác gần đây');
    expect(recent.getByRole('listitem').textContent).toMatch(/Khóa tài khoản.*la•••@example\.com/);
    serve({ 'GET /audit': { body: { entries: [], nextBefore: null } } });
    await user.click(recent.getByRole('link', { name: 'Xem toàn bộ nhật ký' }));
    await screen.findByRole('heading', { name: 'Nhật ký', level: 1 });
  });

  it('tells an empty log from one that could not be read', async () => {
    await show({ recent: [] });
    expect(section('Thao tác gần đây').getByText('Chưa có thao tác nào.')).toBeTruthy();
  });
  it('tells a log that could not be read from an empty one', async () => {
    await show({ recent: [], unreadable: ['audit'] });
    expect(section('Thao tác gần đây').getByText('Không đọc được.')).toBeTruthy();
    expect(screen.queryByText('Chưa có thao tác nào.')).toBeNull();
  });
});

describe('refreshing', () => {
  it('asks again every 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { requests, routes } = await show();
    const asked = () => requests.filter((r) => r.route === 'GET /overview').length;
    expect(asked()).toBe(1);
    routes['GET /overview'] = { body: overview({ live: { onLine: 99, delayed: 0, stopped: 0, incidents: 0 } }) };
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(asked()).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(asked()).toBe(2);
    await screen.findByText('99');
  });

  it('keeps the old figures when it fails, and says so until it works again', async () => {
    const { user, routes } = await show();
    routes['GET /overview'] = null;
    fireEvent(window, new Event('visibilitychange'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Không làm mới được/);
    expect(section('Đang chạy').getByText('12')).toBeTruthy();
    routes['GET /overview'] = { body: overview() };
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('says why there is nothing to show, and tries again', async () => {
    const routes: Routes = { 'GET /overview': { status: 500, body: {} } };
    serve(routes);
    const user = open('/');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Máy chủ gặp lỗi/);
    routes['GET /overview'] = { body: overview() };
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Không có việc cần xử lý.');
  });
});
