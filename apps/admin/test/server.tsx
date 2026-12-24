import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminAccountDto, AuditEntryDto } from '@vr/core';
import { vi } from 'vitest';
import { App } from '../src/App';

/** What the stubbed server answers; null when it does not answer at all. */
export type Reply = { status?: number; body?: unknown } | null;
export type Request = { route: string; query: URLSearchParams; body: unknown };
export type Routes = Record<string, Reply | ((request: Request) => Reply | Promise<Reply>)>;

export const refusal = (status: number, code: string): Reply => ({ status, body: { error: { code, message: 'raw' } } });

/** Stubs `fetch` with `routes`, whose keys are like `GET /overview`. Change them during a test to change the answers. */
export function serve(routes: Routes): Request[] {
  const requests: Request[] = [];
  routes['GET /me'] ??= { body: { name: 'Hải', email: 'op@example.com' } };
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    const route = `${init.method} ${url.pathname.replace('/admin/api', '')}`;
    const request = { route, query: url.searchParams, body: init.body === undefined ? undefined : JSON.parse(String(init.body)) };
    requests.push(request);
    const found = routes[route];
    const reply = typeof found === 'function' ? await found(request) : found;
    if (reply === undefined) throw new Error(`No answer for ${route}`);
    if (reply === null) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  }));
  return requests;
}

export function open(path: string, options?: Parameters<typeof userEvent.setup>[0]) {
  window.history.replaceState(null, '', `/admin${path}`);
  render(<App />);
  return userEvent.setup(options);
}

/** An answer that waits until `send` is called. */
export function held() {
  let send!: (reply: Reply) => void;
  const reply = new Promise<Reply>((resolve) => (send = resolve));
  return { reply, send };
}

export const account = (over: Partial<AdminAccountDto> = {}): AdminAccountDto => ({
  id: 'a1',
  name: 'Trần Thị Lan',
  email: 'Lan@example.com',
  emailVerified: true,
  phone: null,
  methods: ['password'],
  sessions: 2,
  lastActiveAt: '2026-12-24T02:00:00Z',
  createdAt: '2026-11-02T02:00:00Z',
  ban: null,
  isAdmin: false,
  ...over,
});

export const entry = (over: Partial<AuditEntryDto> = {}): AuditEntryDto => ({
  id: 1,
  at: '2026-12-24T02:12:00Z',
  actorEmail: 'op@example.com',
  action: 'account.ban',
  target: { type: 'account', id: 'a1', label: 'la•••@example.com' },
  detail: { reason: 'Gửi thư rác' },
  ...over,
});
