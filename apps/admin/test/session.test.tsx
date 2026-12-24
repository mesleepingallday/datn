import { useMutation, useQuery } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { api } from '../src/lib/api';

// A page that asks the API, in place of the real one.
vi.mock('../src/pages/Accounts', () => ({
  Accounts: function Probe() {
    const list = useQuery({ queryKey: ['probe'], queryFn: () => api<{ text: string }>('/probe') });
    const action = useMutation({ mutationFn: () => api('/act', { method: 'POST' }) });
    return (
      <>
        <h1>Trang thử</h1>
        <p>{list.data?.text}</p>
        <button onClick={() => void list.refetch()}>Tải lại</button>
        <button onClick={() => action.mutate()}>Thao tác</button>
      </>
    );
  },
}));

type Answer = { status?: number; body?: unknown };
const ME: Answer = { body: { name: 'Hải', email: 'op@example.com' } };
const NO_SESSION: Answer = { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'raw' } } };
const NOT_ADMIN: Answer = { status: 403, body: { error: { code: 'ADMIN_ONLY', message: 'raw' } } };

let answers: Record<string, Answer | null>;
let requests: { path: string; init: RequestInit | undefined }[];

beforeEach(() => {
  requests = [];
  answers = {
    '/admin/api/me': ME,
    '/admin/api/probe': { body: { text: 'Danh sách' } },
    '/api/auth/sign-in/email': { body: { redirect: false } },
    '/api/auth/sign-out': { body: { success: true } },
  };
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    requests.push({ path, init });
    const found = answers[path];
    if (!found) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(found.body), { status: found.status ?? 200 });
  }));
});

const open = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App />);
  return userEvent.setup();
};
const form = () => screen.findByRole('heading', { name: 'Đăng nhập' });
async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), ' op@example.com ');
  await user.type(screen.getByLabelText('Mật khẩu'), 'mat khau');
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

describe('the session', () => {
  it('is loading until the server answers', async () => {
    open('/admin/accounts');
    expect(screen.getByRole('status').textContent).toBe('Đang tải…');
    expect(screen.queryByRole('navigation')).toBeNull();
    await screen.findByText('Trang thử');
  });

  it('shows the page of the address and who is signed in', async () => {
    open('/admin/accounts');
    await screen.findByText('Danh sách');
    expect(screen.getByText('op@example.com')).toBeTruthy();
    const current = screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map((a) => a.textContent)).toEqual(['Tài khoản']);
  });

  it('puts a link past the navigation first', async () => {
    const user = open('/admin/');
    await screen.findByRole('navigation');
    await user.tab();
    expect(document.activeElement?.textContent).toBe('Bỏ qua điều hướng');
    expect(document.querySelector(document.activeElement!.getAttribute('href')!)?.tagName).toBe('MAIN');
  });

  it('asks a visitor to sign in, then opens the page of the address', async () => {
    answers['/admin/api/me'] = NO_SESSION;
    const user = open('/admin/accounts?q=lan&page=2');
    await form();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByText(/hết hạn/)).toBeNull();
    expect(screen.getByText(/Google.*“Quên mật khẩu”/)).toBeTruthy();

    answers['/admin/api/me'] = ME;
    await fillIn(user);
    await screen.findByText('Trang thử');
    expect(window.location.pathname + window.location.search).toBe('/admin/accounts?q=lan&page=2');
    const signIn = requests.find((r) => r.path === '/api/auth/sign-in/email')!;
    expect(signIn.init?.method).toBe('POST');
    expect(JSON.parse(String(signIn.init?.body))).toEqual({ email: 'op@example.com', password: 'mat khau' });
  });

  it.each(['Tải lại', 'Thao tác'])('goes back to the form on a 401 in the middle (%s) and keeps the address', async (button) => {
    const user = open('/admin/accounts?q=lan');
    await screen.findByText('Danh sách');
    answers['/admin/api/me'] = answers['/admin/api/probe'] = answers['/admin/api/act'] = NO_SESSION;
    await user.click(screen.getByRole('button', { name: button }));
    await form();
    expect(screen.getByText(/hết hạn/)).toBeTruthy();
    expect(screen.queryByText('Danh sách')).toBeNull();

    answers['/admin/api/me'] = ME;
    answers['/admin/api/probe'] = { body: { text: 'Danh sách mới' } };
    await fillIn(user);
    await screen.findByText('Trang thử');
    // What the last operator saw is gone, not shown while the new list loads.
    expect(screen.queryByText('Danh sách')).toBeNull();
    await screen.findByText('Danh sách mới');
    expect(window.location.search).toBe('?q=lan');
  });

  it('tells an account that is not an operator so, and lets it sign out', async () => {
    answers['/admin/api/me'] = NOT_ADMIN;
    const user = open('/admin/accounts');
    await screen.findByRole('heading', { name: 'Tài khoản này không có quyền quản trị' });
    expect(screen.queryByRole('navigation')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await form();
    expect(screen.queryByText(/hết hạn/)).toBeNull();
    expect(requests.some((r) => r.path === '/api/auth/sign-out' && r.init?.method === 'POST')).toBe(true);
  });

  it('notices in the middle that the account is no longer an operator', async () => {
    const user = open('/admin/accounts');
    await screen.findByText('Danh sách');
    answers['/admin/api/probe'] = NOT_ADMIN;
    await user.click(screen.getByRole('button', { name: 'Tải lại' }));
    await screen.findByRole('heading', { name: 'Tài khoản này không có quyền quản trị' });
  });

  it('says that there is no server, and tries again', async () => {
    answers['/admin/api/me'] = null;
    const user = open('/admin/accounts');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Không kết nối được máy chủ/);
    answers['/admin/api/me'] = ME;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText('Danh sách');
  });

  it('keeps the page while the server is away', async () => {
    const user = open('/admin/accounts');
    await screen.findByText('Danh sách');
    answers['/admin/api/me'] = answers['/admin/api/probe'] = null;
    await user.click(screen.getByRole('button', { name: 'Tải lại' }));
    fireEvent(window, new Event('visibilitychange')); // asks who is signed in again
    for (const path of ['/admin/api/probe', '/admin/api/me']) {
      await waitFor(() => expect(requests.filter((r) => r.path === path).length).toBeGreaterThan(1));
    }
    await act(async () => {}); // the failures arrive
    expect(screen.getByText('Danh sách')).toBeTruthy();
  });

  it('signs out, and says so when it cannot', async () => {
    const user = open('/admin/accounts');
    await screen.findByText('Danh sách');
    answers['/api/auth/sign-out'] = null;
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Không kết nối được máy chủ/);
    answers['/api/auth/sign-out'] = { body: { success: true } };
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await form();
  });
});

describe('the sign-in form', () => {
  beforeEach(() => {
    answers['/admin/api/me'] = NO_SESSION;
  });

  it.each([
    [401, 'INVALID_EMAIL_OR_PASSWORD', /Email hoặc mật khẩu không đúng/],
    [403, 'EMAIL_NOT_VERIFIED', /chưa được xác minh/],
    [403, 'BANNED_USER', /đã bị khóa/],
    [429, undefined, /quá nhiều lần/],
  ])('explains %i %s', async (status, code, text) => {
    answers['/api/auth/sign-in/email'] = { status, body: { code, message: 'raw' } };
    const user = open('/admin/');
    await form();
    await fillIn(user);
    expect((await screen.findByRole('alert')).textContent).toMatch(text);
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toContain('op@example.com');
  });

  it('explains AUTH_NOT_CONFIGURED in our own error body', async () => {
    answers['/api/auth/sign-in/email'] = { status: 503, body: { error: { code: 'AUTH_NOT_CONFIGURED', message: 'raw' } } };
    const user = open('/admin/');
    await form();
    await fillIn(user);
    expect((await screen.findByRole('alert')).textContent).toMatch(/chưa bật tài khoản/);
  });

  it('asks for what is missing without a request', async () => {
    const user = open('/admin/');
    await form();
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    const email = screen.getByLabelText('Email');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(email.getAttribute('aria-describedby')!)?.textContent).toBe('Hãy nhập email.');
    expect(document.activeElement).toBe(email);
    expect(requests.map((r) => r.path)).toEqual(['/admin/api/me']);
  });
});
