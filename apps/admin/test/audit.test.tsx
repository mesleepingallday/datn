import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { entry, open, serve, type Request, type Routes } from './server';

const ENTRIES = [
  entry({ id: 5, action: 'account.delete', detail: {} }),
  entry({ id: 4, action: 'account.unban', detail: {} }),
  entry({ id: 3, action: 'account.revoke_sessions', detail: { sessions: 2 } }),
  entry({ id: 2 }),
  entry({ id: 1, target: null }),
];
/** Pages of 2. */
const pages = ({ query }: Request) => {
  const rest = ENTRIES.filter((e) => e.id < Number(query.get('before') ?? Infinity));
  return { body: { entries: rest.slice(0, 2), nextBefore: rest.length > 2 ? rest[1]!.id : null } };
};
const actions = () => screen.getAllByRole('row').slice(1).map((tr) => within(tr).getAllByRole('cell')[2]!.textContent);

function show(routes: Routes = { 'GET /audit': pages }) {
  return { routes, requests: serve(routes), user: open('/audit') };
}

describe('the log', () => {
  it('has the time, who, what, on what and the detail', async () => {
    show({ 'GET /audit': { body: { entries: [entry()], nextBefore: null } } });
    await screen.findByRole('table');
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Lúc', 'Người làm', 'Thao tác', 'Đối tượng', 'Chi tiết']);
    expect(screen.getAllByRole('cell').map((td) => td.textContent)).toEqual([
      '09:12 24/12/2026', 'op@example.com', 'Khóa tài khoản', 'la•••@example.com', 'Lý do: Gửi thư rác',
    ]);
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
  });

  it('adds the next page below until there is none', async () => {
    const { user, requests } = show();
    await user.click(await screen.findByRole('button', { name: 'Xem thêm' }));
    await waitFor(() => expect(actions().length).toBe(4));
    await user.dblClick(screen.getByRole('button', { name: 'Xem thêm' }));
    await waitFor(() => expect(actions().length).toBe(5));
    expect(actions()).toEqual(['Xóa tài khoản', 'Mở khóa tài khoản', 'Đăng xuất khỏi mọi thiết bị', 'Khóa tài khoản', 'Khóa tài khoản']);
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
    expect(document.activeElement).toBe(screen.getAllByRole('row').at(-1)); // the button is gone: on to what is new
    expect(requests.filter((r) => r.route === 'GET /audit').map((r) => r.query.get('before')).slice(0, 2)).toEqual([null, '4']);
  });

  it('keeps what it has when the next page fails, and tries that page again', async () => {
    const { user, routes } = show();
    const more = await screen.findByRole('button', { name: 'Xem thêm' });
    routes['GET /audit'] = null;
    await user.click(more);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Không kết nối được máy chủ/);
    expect(actions().length).toBe(2);
    routes['GET /audit'] = pages;
    await user.click(screen.getByRole('button', { name: 'Xem thêm' }));
    await waitFor(() => expect(actions().length).toBe(4));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says that it could not be refreshed', async () => {
    const { routes } = show();
    await screen.findByRole('table');
    routes['GET /audit'] = null;
    fireEvent(window, new Event('visibilitychange'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Không làm mới được/);
    expect(actions().length).toBe(2);
  });

  it('says that it is empty', async () => {
    show({ 'GET /audit': { body: { entries: [], nextBefore: null } } });
    await screen.findByText('Chưa có thao tác nào');
  });
});
