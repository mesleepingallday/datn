import { act, screen, waitFor, within } from '@testing-library/react';
import type { AdminAccountDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { account, held, open, refusal, serve, type Reply, type Request, type Routes } from './server';

/** Pages of 2 of `accounts`; the search is by name. */
const listOf = (accounts: () => AdminAccountDto[]) => ({ query }: Request): Reply => {
  const page = Number(query.get('page') ?? 1);
  const found = accounts().filter((a) => a.name.includes(query.get('q') ?? ''));
  return { body: { accounts: found.slice((page - 1) * 2, page * 2), total: found.length, page, pageSize: 2 } };
};

const LAN = account();
const PHONE = account({ id: 'a2', name: 'Khách', email: null, phone: '+84912345678', methods: ['phone'] });

function show(accounts: AdminAccountDto[], path = '/accounts', more: Routes = {}) {
  const store = { accounts };
  const routes: Routes = { 'GET /accounts': listOf(() => store.accounts), ...more };
  const requests = serve(routes);
  return { store, routes, requests, user: open(path) };
}
type User = ReturnType<typeof open>;

const params = () => Object.fromEntries(new URLSearchParams(window.location.search));
const row = (name: string) => screen.findByRole('row', { name: new RegExp(name) });
const menuButton = (name: string) => screen.findByRole('button', { name: `Thao tác với ${name}` });
async function choose(user: User, name: string, item: string) {
  await user.click(await menuButton(name));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}
const sent = (requests: Request[], action: string) => requests.filter((r) => r.route === `POST /accounts/${action}`);
const searchBox = () => screen.getByRole<HTMLInputElement>('searchbox', { name: /Tìm/ });

describe('the list', () => {
  it('shows what there is to know of an account', async () => {
    show([account({ methods: ['password', 'google'], ban: { reason: 'Gửi thư rác' }, emailVerified: false }), PHONE]);
    const lan = (await row('Trần Thị Lan')).textContent!;
    for (const text of ['Lan@example.com', 'chưa xác minh', 'Mật khẩu, Google', 'Bị khóa', 'Gửi thư rác']) expect(lan).toContain(text);
    const phone = (await row('Khách')).textContent!;
    expect(phone).toContain('0912 345 678');
    expect(phone).not.toContain('chưa xác minh');
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Tài khoản', 'Cách đăng nhập', 'Phiên', 'Hoạt động gần nhất (trễ tối đa 1 ngày)', 'Tạo lúc', 'Trạng thái', 'Thao tác',
    ]);
  });

  it('gives an operator no menu', async () => {
    show([account({ isAdmin: true })]);
    const admin = within(await row('Trần Thị Lan'));
    expect(admin.getByText('Quản trị')).toBeTruthy();
    expect(admin.queryByRole('button')).toBeNull();
  });

  it('offers a banned operator only to lift the ban', async () => {
    const operator = account({ isAdmin: true, ban: { reason: 'Spam' } });
    const { user, store } = show([operator], '/accounts', {
      'POST /accounts/a1/unban': () => {
        store.accounts = [{ ...operator, ban: null }];
        return { body: store.accounts[0] };
      },
    });
    await user.click(await menuButton('Trần Thị Lan'));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Mở khóa']);
    expect(screen.queryByRole('separator')).toBeNull();
    await user.click(screen.getByRole('menuitem'));
    await screen.findByText('Đã mở khóa Trần Thị Lan.');
    await waitFor(() => expect(screen.queryByRole('button', { name: /Thao tác/ })).toBeNull());
    expect(document.activeElement).toBe(searchBox()); // its button is gone
  });

  it('offers to lift a ban in place of banning', async () => {
    const { user } = show([account({ ban: { reason: null } })]);
    await user.click(await menuButton('Trần Thị Lan'));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Đăng xuất khỏi mọi thiết bị', 'Mở khóa', 'Xóa…']);
  });

  it('says why it could not be read, and tries again', async () => {
    const { user, routes } = show([LAN], '/accounts', { 'GET /accounts': { status: 500, body: {} } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/Máy chủ gặp lỗi/);
    routes['GET /accounts'] = listOf(() => [LAN]);
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await row('Trần Thị Lan');
  });
});

describe('search and pages', () => {
  const MANY = ['Anh', 'Bình', 'Lan 1', 'Lan 2', 'Lan 3'].map((name, i) => account({ id: `m${i}`, name }));

  it('puts the search in the address once typing stops, and goes back to page 1', async () => {
    const { user, requests } = show(MANY, '/accounts?page=2');
    await row('Lan 1');
    await user.type(searchBox(), ' Lan ');
    expect(params()).toEqual({ page: '2' });
    await waitFor(() => expect(params()).toEqual({ q: 'Lan' }));
    await screen.findByText('3 tài khoản khớp với “Lan”');
    expect(searchBox().value).toBe(' Lan '); // what is typed is left alone
    expect(requests.filter((r) => r.route === 'GET /accounts').map((r) => r.query.get('q'))).toEqual([null, 'Lan']);
  });

  it('starts from the address, and follows it', async () => {
    const { user } = show(MANY, '/accounts?q=Lan&page=2');
    await row('Lan 3');
    expect(searchBox().value).toBe('Lan');
    await user.click(screen.getByRole('link', { name: 'Tài khoản' }));
    await row('Anh');
    expect(searchBox().value).toBe('');
    expect(params()).toEqual({});
  });

  it('goes through the pages', async () => {
    const { user } = show(MANY, '/accounts?q=Lan');
    await row('Lan 1');
    const [previous, next] = [screen.getByRole('button', { name: 'Trang trước' }), screen.getByRole('button', { name: 'Trang sau' })];
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    await user.click(previous);
    expect(params()).toEqual({ q: 'Lan' });
    await user.click(next);
    await row('Lan 3');
    expect(params()).toEqual({ q: 'Lan', page: '2' });
    expect(screen.getByText('Trang 2/2')).toBeTruthy();
    // At the end the button keeps the focus, and does nothing.
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(next).toHaveProperty('disabled', false);
    expect(document.activeElement).toBe(next);
    await user.keyboard('{Enter}');
    expect(params()).toEqual({ q: 'Lan', page: '2' });
    await user.click(previous);
    await row('Lan 1');
    expect(params()).toEqual({ q: 'Lan' });
  });

  it('goes to the last page there is when the results have shrunk', async () => {
    show(MANY, '/accounts?page=9');
    await row('Lan 3');
    expect(params()).toEqual({ page: '3' });
  });

  it.each(['0', '-1', 'x', '1.5'])('takes page %s for the first', async (page) => {
    const { requests } = show(MANY, `/accounts?page=${page}`);
    await row('Anh');
    expect(requests.find((r) => r.route === 'GET /accounts')!.query.get('page')).toBe('1');
  });

  it.each(['Lan', 'Zoe'])('claims no count for a new search before its answer is there (after %s)', async (before) => {
    const { user, routes } = show(MANY, `/accounts?q=${before}`);
    await screen.findByText(new RegExp(`khớp với “${before}”`));
    const { reply, send } = held();
    routes['GET /accounts'] = () => reply;
    await user.clear(searchBox());
    await user.type(searchBox(), 'Anh');
    await waitFor(() => expect(params()).toEqual({ q: 'Anh' }));
    // The address changes a moment before the page is drawn again; the answer is held until below.
    await screen.findByText('Đang tải…');
    expect(screen.queryByText(/khớp với/)).toBeNull();
    await act(async () => send({ body: { accounts: [MANY[0]], total: 1, page: 1, pageSize: 2 } }));
    await screen.findByText('1 tài khoản khớp với “Anh”');
  });

  it('has a pager that cannot be pressed while another page loads', async () => {
    const { user, routes } = show(MANY);
    await row('Anh');
    const [previous, next] = [screen.getByRole('button', { name: 'Trang trước' }), screen.getByRole('button', { name: 'Trang sau' })];
    const { reply, send } = held();
    routes['GET /accounts'] = () => reply;
    await user.click(next);
    expect(params()).toEqual({ page: '2' });
    expect([previous, next].map((b) => b.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
    await user.click(next);
    expect(params()).toEqual({ page: '2' });
    expect(document.activeElement).toBe(next);
    await act(async () => send({ body: { accounts: MANY.slice(2, 4), total: 5, page: 2, pageSize: 2 } }));
    await row('Lan 1');
    expect([previous, next].map((b) => b.getAttribute('aria-disabled'))).toEqual([null, null]);
  });

  it('searches for one line of text, which is all the API takes', async () => {
    const { user, requests } = show(MANY, '/accounts?q=%00Lan%091');
    await row('Lan 1');
    expect(searchBox().value).toBe('Lan 1');
    await user.clear(searchBox());
    await user.click(searchBox());
    await user.paste('Lan\t2');
    await row('Lan 2');
    expect(requests.filter((r) => r.route === 'GET /accounts').map((r) => r.query.get('q'))).toEqual(['Lan 1', 'Lan 2']);
  });

  it('says that nothing matches', async () => {
    show(MANY, '/accounts?q=Zoe&page=3');
    await screen.findByText('Không có tài khoản nào khớp với “Zoe”');
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('signing out everywhere', () => {
  it('says how many sessions ended, and refreshes the list', async () => {
    const { user, store, requests } = show([LAN], '/accounts', {
      'POST /accounts/a1/revoke-sessions': () => {
        store.accounts = [{ ...LAN, sessions: 0, lastActiveAt: null }];
        return { body: { sessions: 2 } };
      },
    });
    await choose(user, LAN.name, 'Đăng xuất khỏi mọi thiết bị');
    await screen.findByText('Đã đăng xuất Trần Thị Lan khỏi mọi thiết bị (2 phiên).');
    expect(screen.getByText(/Đã đăng xuất/).closest('[role=status]')).toBeTruthy();
    expect(sent(requests, 'a1/revoke-sessions').length).toBe(1);
    await waitFor(() => expect(requests.filter((r) => r.route === 'GET /accounts').length).toBe(2));
    expect(document.activeElement).toBe(await menuButton(LAN.name));
  });

  it('leaves the focus alone after another page has come', async () => {
    const MORE = ['Anh', 'Bình', 'Chi'].map((name, i) => account({ id: `m${i}`, name }));
    const { user, store, requests } = show(MORE, '/accounts', { 'POST /accounts/m0/revoke-sessions': { body: { sessions: 1 } } });
    await choose(user, 'Anh', 'Đăng xuất khỏi mọi thiết bị');
    await screen.findByText(/Đã đăng xuất Anh/);
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    await row('Chi');
    await user.click(document.body);
    expect(document.activeElement).toBe(document.body);
    store.accounts = [...MORE.slice(0, 2), { ...MORE[2]!, name: 'Dung' }];
    const reads = requests.length;
    act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))); // back to this tab
    await row('Dung');
    expect(requests.length).toBeGreaterThan(reads);
    expect(document.activeElement).toBe(document.body);
  });

  it('says what went wrong', async () => {
    const { user } = show([LAN], '/accounts', { 'POST /accounts/a1/revoke-sessions': refusal(403, 'TARGET_IS_ADMIN') });
    await choose(user, LAN.name, 'Đăng xuất khỏi mọi thiết bị');
    await screen.findByText(/Đây là tài khoản quản trị/);
  });
});

it.each([
  ['Đăng xuất khỏi mọi thiết bị', 'revoke-sessions', LAN, { sessions: 2 }],
  ['Mở khóa', 'unban', account({ ban: { reason: 'Spam' } }), LAN],
])('while “%s” runs, no menu starts anything', async (item, action, target, answer) => {
  const { reply, send } = held();
  const { user, requests } = show([target, PHONE], '/accounts', { [`POST /accounts/a1/${action}`]: () => reply });
  await choose(user, target.name, item);
  await waitFor(async () => expect((await menuButton(target.name)).getAttribute('aria-busy')).toBe('true'));
  for (const name of [target.name, PHONE.name]) {
    await user.click(await menuButton(name));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.getAttribute('aria-disabled'))).toEqual(['true', 'true', 'true']);
    for (const i of items) await user.click(i);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Escape}');
  }
  expect(requests.filter((r) => r.route.startsWith('POST')).map((r) => r.route)).toEqual([`POST /accounts/a1/${action}`]);
  await act(async () => send({ body: answer }));
  await user.click(await menuButton(target.name));
  expect((await screen.findAllByRole('menuitem')).map((i) => i.getAttribute('aria-disabled'))).toEqual([null, null, null]);
});

describe('banning', () => {
  it('sends the trimmed reason once on a double click, then closes and says so', async () => {
    const { reply, send } = held();
    const { user, store, requests } = show([LAN], '/accounts', { 'POST /accounts/a1/ban': () => reply });
    await choose(user, LAN.name, 'Khóa…');
    const dialog = within(await screen.findByRole('dialog', { name: 'Khóa Trần Thị Lan?' }));
    const reason = dialog.getByRole<HTMLTextAreaElement>('textbox', { name: 'Lý do' });
    expect(document.activeElement).toBe(reason);
    expect(reason.maxLength).toBe(200);
    await user.type(reason, '  Gửi thư rác ');
    expect(dialog.getByText('14/200')).toBeTruthy();
    const press = dialog.getByRole('button', { name: 'Khóa tài khoản' });
    await user.dblClick(press);
    expect(press.getAttribute('aria-disabled')).toBe('true');
    await user.click(press);
    await user.keyboard('{Escape}'); // the request is running
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(sent(requests, 'a1/ban').map((r) => r.body)).toEqual([{ reason: 'Gửi thư rác' }]);

    store.accounts = [{ ...LAN, ban: { reason: 'Gửi thư rác' } }];
    await act(async () => send({ body: store.accounts[0] }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Đã khóa Trần Thị Lan.').closest('[role=status]')).toBeTruthy();
    await screen.findByText('Bị khóa');
    const button = await menuButton(LAN.name);
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('sends a reason of several lines as one', async () => {
    const { user, requests } = show([LAN], '/accounts', { 'POST /accounts/a1/ban': { body: LAN } });
    await choose(user, LAN.name, 'Khóa…');
    await user.type(await screen.findByRole('textbox', { name: 'Lý do' }), 'Gửi thư rác{Enter}{Enter}Đã nhắc');
    await user.click(screen.getByRole('button', { name: 'Khóa tài khoản' }));
    await screen.findByText('Đã khóa Trần Thị Lan.');
    expect(sent(requests, 'a1/ban').map((r) => r.body)).toEqual([{ reason: 'Gửi thư rác Đã nhắc' }]);
  });

  it('asks for a reason without a request', async () => {
    const { user, requests } = show([LAN]);
    await choose(user, LAN.name, 'Khóa…');
    await user.type(await screen.findByRole('textbox', { name: 'Lý do' }), '   ');
    await user.click(screen.getByRole('button', { name: 'Khóa tài khoản' }));
    const reason = screen.getByRole('textbox', { name: 'Lý do' });
    expect(reason.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Hãy nhập lý do.')).toBeTruthy();
    expect(document.activeElement).toBe(reason);
    expect(sent(requests, 'a1/ban')).toEqual([]);
  });

  it('keeps a 409 in the dialog, in Vietnamese, and refreshes the list', async () => {
    const { user, requests } = show([LAN], '/accounts', { 'POST /accounts/a1/ban': refusal(409, 'ALREADY_BANNED') });
    await choose(user, LAN.name, 'Khóa…');
    await user.type(await screen.findByRole('textbox', { name: 'Lý do' }), 'Spam');
    await user.click(screen.getByRole('button', { name: 'Khóa tài khoản' }));
    const dialog = screen.getByRole('dialog');
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Tài khoản này đã bị khóa từ trước.');
    await waitFor(() => expect(requests.filter((r) => r.route === 'GET /accounts').length).toBe(2));
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    const button = await menuButton(LAN.name);
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('lifts a ban without a dialog', async () => {
    const { user, store } = show([account({ ban: { reason: 'Spam' } })], '/accounts', {
      'POST /accounts/a1/unban': () => {
        store.accounts = [LAN];
        return { body: LAN };
      },
    });
    await choose(user, LAN.name, 'Mở khóa');
    await screen.findByText('Đã mở khóa Trần Thị Lan.');
    await waitFor(() => expect(screen.queryByText('Bị khóa')).toBeNull());
  });
});

describe('deleting', () => {
  async function openDelete(user: User, name: string) {
    await choose(user, name, 'Xóa…');
    const dialog = within(await screen.findByRole('dialog', { name: `Xóa ${name}?` }));
    return { dialog, field: dialog.getByRole('textbox'), press: dialog.getByRole<HTMLButtonElement>('button', { name: 'Xóa tài khoản' }) };
  }

  it('needs the email, in any letter case', async () => {
    const { user, store, requests } = show([LAN, PHONE], '/accounts', {
      'POST /accounts/a1/delete': () => {
        store.accounts = [PHONE];
        return { body: { ok: true } };
      },
    });
    const { dialog, field, press } = await openDelete(user, LAN.name);
    expect(dialog.getByText(/không thể hoàn tác/i)).toBeTruthy();
    expect(press.disabled).toBe(true);
    await user.type(field, 'lan@example.co');
    expect(press.disabled).toBe(true);
    await user.type(field, '{Enter}');
    expect(sent(requests, 'a1/delete')).toEqual([]);
    await user.type(field, 'M ');
    expect(press.disabled).toBe(false);
    await user.dblClick(press);
    await screen.findByText('Đã xóa Trần Thị Lan.');
    expect(sent(requests, 'a1/delete').map((r) => r.body)).toEqual([{ confirm: 'lan@example.coM' }]);
    await waitFor(() => expect(screen.queryByRole('row', { name: /Trần Thị Lan/ })).toBeNull());
    expect(document.activeElement).toBe(searchBox()); // the row and its button are gone
  });

  it('takes the phone number of an account that has no email, in any form', async () => {
    const { user } = show([PHONE]);
    const { field, press } = await openDelete(user, PHONE.name);
    await user.type(field, '091 234 567');
    expect(press.disabled).toBe(true);
    for (const typed of ['0912345678', '0912 345 678', '+84 912.345.678']) {
      await user.clear(field);
      await user.type(field, typed);
      expect(press.disabled, typed).toBe(false);
    }
  });

  it('says that a ban goes with the account', async () => {
    const ban = { reason: 'Spam' };
    const { user } = show([account({ ban }), { ...PHONE, ban }]);
    const byEmail = await openDelete(user, LAN.name);
    expect(byEmail.dialog.getByText(/gỡ luôn lệnh khóa.*đăng ký lại bằng email này/)).toBeTruthy();
    await user.keyboard('{Escape}');
    const byPhone = await openDelete(user, PHONE.name);
    expect(byPhone.dialog.getByText(/gỡ luôn lệnh khóa.*đăng ký lại bằng số điện thoại này/)).toBeTruthy();
  });

  it('says nothing of a ban when there is none', async () => {
    const { user } = show([LAN]);
    const { dialog } = await openDelete(user, LAN.name);
    expect(dialog.queryByText(/lệnh khóa/)).toBeNull();
  });

  it('takes only the email of an account that has both', async () => {
    const { user } = show([account({ phone: '+84912345678' })]);
    const { field, press } = await openDelete(user, LAN.name);
    await user.type(field, '0912345678');
    expect(press.disabled).toBe(true);
  });
});

it('signs the operator out of the page when the session has ended', async () => {
  const { user, routes } = show([LAN], '/accounts?q=Lan', { 'POST /accounts/a1/ban': refusal(401, 'UNAUTHENTICATED') });
  await choose(user, LAN.name, 'Khóa…');
  await user.type(await screen.findByRole('textbox', { name: 'Lý do' }), 'Spam');
  routes['GET /me'] = refusal(401, 'UNAUTHENTICATED');
  await user.click(screen.getByRole('button', { name: 'Khóa tài khoản' }));
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Email')));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(params()).toEqual({ q: 'Lan' });
});
