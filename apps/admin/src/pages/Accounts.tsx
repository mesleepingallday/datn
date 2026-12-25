import { formatVnPhone, type AdminAccountDto, type AdminAccountPageDto } from '@vr/core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Ago, Button, EmptyState, ErrorState, Loading, PageHeader, RefreshFailed, Tag, TextField } from '../components/ui';
import { errorText } from '../lib/api';
import { oneLine } from '../lib/format';
import { METHODS, nameOf } from '../lib/labels';
import { useAccounts, useRevokeSessions, useUnban } from '../lib/queries';
import { AccountMenu, BanDialog, DeleteDialog, type AccountAction } from './AccountActions';

const SEARCH_MS = 300;
/** The API refuses a longer one. */
const SEARCH_MAX = 100;

/** The search and the page are in the address: `?q=&page=`, without what is empty or 1. */
function useListAddress() {
  const [params, setParams] = useSearchParams();
  const page = params.get('page') ?? '';
  return {
    q: oneLine(params.get('q') ?? '').slice(0, SEARCH_MAX),
    page: /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1,
    go: (q: string, page: number, options?: { replace: boolean }) => setParams({ ...(q && { q }), ...(page > 1 && { page: String(page) }) }, options),
  };
}

/** What is typed in the search box, given to `onSearch` once typing stops. It follows `q` when that changes by itself. */
function useSearchText(q: string, onSearch: (q: string) => void) {
  const [text, setText] = useState(q);
  const last = useRef(q);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (q === last.current) return;
    last.current = q;
    clearTimeout(timer.current);
    setText(q);
  }, [q]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function search(typed: string) {
    clearTimeout(timer.current);
    const next = oneLine(typed);
    if (next === last.current) return;
    last.current = next;
    onSearch(next);
  }
  return {
    text,
    type(typed: string) {
      setText(typed);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => search(typed), SEARCH_MS);
    },
    searchNow: () => search(text),
  };
}

export function Accounts() {
  const { q, page, go } = useListAddress();
  const { data, error, dataUpdatedAt, isPlaceholderData, refetch } = useAccounts(q, page);
  const searchBox = useRef<HTMLInputElement>(null);
  const search = useSearchText(q, (next) => {
    setResult(null);
    go(next, 1, { replace: true });
  });

  const revoke = useRevokeSessions();
  const unban = useUnban();
  const [result, setResult] = useState<{ text: string; failed?: boolean } | null>(null);
  /** The account whose menu started the request that is running, or the last one. */
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ action: 'ban' | 'delete'; account: AdminAccountDto } | null>(null);
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const running = revoke.busy || unban.busy;

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const pastTheEnd = data !== undefined && !isPlaceholderData && page > pages;
  useEffect(() => {
    if (pastTheEnd) go(q, pages, { replace: true });
  });

  // An operator's row loses its button, and with it the focus, once the ban is lifted.
  useEffect(() => {
    if (menuButton.current?.isConnected !== false) return;
    menuButton.current = null; // also when the focus is elsewhere: a later refresh must not take it
    if (document.activeElement === document.body) searchBox.current?.focus();
  }, [data]);

  function act(action: AccountAction, account: AdminAccountDto, button: HTMLButtonElement | null) {
    const name = nameOf(account);
    setResult(null);
    menuButton.current = button;
    if (action === 'ban' || action === 'delete') {
      setAsking({ action, account });
      return;
    }
    setActingOn(account.id);
    const onError = (err: Error) => setResult({ failed: true, text: `Chưa ${action === 'revoke' ? 'đăng xuất' : 'mở khóa'} được ${name}. ${errorText(err)}` });
    if (action === 'unban') {
      unban.run({ id: account.id }, { onSuccess: () => setResult({ text: `Đã mở khóa ${name}.` }), onError });
    } else {
      revoke.run({ id: account.id }, {
        onSuccess: ({ sessions }) => setResult({ text: sessions > 0 ? `Đã đăng xuất ${name} khỏi mọi thiết bị (${sessions} phiên).` : `${name} không có phiên đăng nhập nào.` }),
        onError,
      });
    }
  }

  const dialog = asking && {
    account: asking.account,
    onClose: () => setAsking(null),
    // The row, and its button, may be gone by the time the dialog closes.
    returnFocusTo: { get current() { return menuButton.current?.isConnected ? menuButton.current : searchBox.current; } },
  };

  return (
    <>
      <PageHeader title="Tài khoản" />
      {data && error && <RefreshFailed error={error} at={dataUpdatedAt} onRetry={() => void refetch()} />}
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          search.searchNow();
        }}
      >
        <TextField
          ref={searchBox}
          type="search"
          label="Tìm theo tên, email hoặc số điện thoại"
          maxLength={SEARCH_MAX}
          autoComplete="off"
          spellCheck={false}
          className="max-w-120 [&_input::-webkit-search-cancel-button]:grayscale"
          value={search.text}
          onChange={(e) => search.type(e.target.value)}
        />
      </form>
      {/* It stays in view: the row acted on may be far down the page. */}
      <p role="status" className="pointer-events-none sticky top-2 z-10 my-2 flex min-h-10 items-center">
        {result && <span className={`rounded-md border border-hairline bg-surface px-4 py-1.5 font-medium wrap-anywhere ${result.failed ? 'text-danger' : 'text-go'}`}>{result.text}</span>}
      </p>
      {data && !pastTheEnd ? (
        <Results
          data={data}
          q={q}
          pages={pages}
          loading={isPlaceholderData}
          onPage={(next) => {
            setResult(null);
            go(q, next);
          }}
        >
          {(account) => <AccountMenu account={account} busy={running && actingOn === account.id} disabled={running} onAction={(action, button) => act(action, account, button)} />}
        </Results>
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <Loading />
      )}
      {dialog && asking.action === 'ban' && (
        <BanDialog
          {...dialog}
          onDone={() => {
            setResult({ text: `Đã khóa ${nameOf(asking.account)}.` });
            setAsking(null);
          }}
        />
      )}
      {dialog && asking.action === 'delete' && (
        <DeleteDialog
          {...dialog}
          onDone={() => {
            menuButton.current = null; // its row is about to go
            setResult({ text: `Đã xóa ${nameOf(asking.account)}.` });
            setAsking(null);
          }}
        />
      )}
    </>
  );
}

type ResultsProps = {
  data: AdminAccountPageDto;
  q: string;
  pages: number;
  /** `data` is of the search or page before. */
  loading: boolean;
  onPage: (page: number) => void;
  /** The menu of an account that can be acted on. */
  children: (account: AdminAccountDto) => ReactNode;
};

function Results({ data: { accounts, total, page }, q, pages, loading, onPage, children }: ResultsProps) {
  if (total === 0) {
    if (loading) return <Loading />;
    return (
      <EmptyState title={q ? `Không có tài khoản nào khớp với “${q}”` : 'Chưa có tài khoản nào'}>
        {q && 'Thử một phần của tên, email hoặc số điện thoại. Gõ không dấu cũng được.'}
      </EmptyState>
    );
  }
  return (
    <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-2">
        <p className="text-ink-2">{loading ? 'Đang tải…' : `${total} tài khoản${q && ` khớp với “${q}”`}`}</p>
        {pages > 1 && (
          // Not while loading: the pages are still those of the search before.
          <nav aria-label="Phân trang" className="flex items-center gap-2">
            <Button aria-label="Trang trước" inactive={loading || page <= 1} onClick={() => onPage(page - 1)} className="px-2!"><ChevronLeft aria-hidden className="size-5" /></Button>
            <span>Trang {page}/{pages}</span>
            <Button aria-label="Trang sau" inactive={loading || page >= pages} onClick={() => onPage(page + 1)} className="px-2!"><ChevronRight aria-hidden className="size-5" /></Button>
          </nav>
        )}
      </div>
      {/* `relative` keeps the hidden heading, which is absolute, inside the box. */}
      <div className="relative overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-sm text-ink-2">
            <tr className="border-b border-hairline *:py-2 *:pr-6 *:align-top *:font-medium *:whitespace-nowrap">
              <th scope="col">Tài khoản</th>
              <th scope="col">Cách đăng nhập</th>
              <th scope="col" className="text-right">Phiên</th>
              {/* A session in use is renewed at most once a day. */}
              <th scope="col">Hoạt động gần nhất <span className="block font-normal">(trễ tối đa 1 ngày)</span></th>
              <th scope="col">Tạo lúc</th>
              <th scope="col">Trạng thái</th>
              <th scope="col"><span className="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <AccountRow key={account.id} account={account}>{(!account.isAdmin || account.ban) && children(account)}</AccountRow>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AccountRow({ account, children }: { account: AdminAccountDto; children: ReactNode }) {
  const { name, email, emailVerified, phone, methods, sessions, lastActiveAt, createdAt, ban, isAdmin } = account;
  return (
    <tr className="border-b border-hairline *:py-3 *:pr-6 *:align-top">
      <th scope="row" className="min-w-52 font-normal">
        <p className="font-medium wrap-anywhere">{name.trim() || <span className="text-ink-2">Không có tên</span>}</p>
        {email && <p className="text-sm text-ink-2 wrap-anywhere">{email}{!emailVerified && ' (chưa xác minh)'}</p>}
        {phone && <p className="text-sm text-ink-2">{formatVnPhone(phone)}</p>}
      </th>
      <td>
        {methods.map((method, i) => <Fragment key={method}>{i > 0 && ', '}<span className="whitespace-nowrap">{METHODS[method] ?? method}</span></Fragment>)}
        {methods.length === 0 && <span className="text-ink-2">Chưa có</span>}
      </td>
      <td className="text-right">{sessions}</td>
      <td className="whitespace-nowrap">{lastActiveAt ? <Ago at={lastActiveAt} /> : <span className="text-ink-2">Không rõ</span>}</td>
      <td className="whitespace-nowrap"><Ago at={createdAt} /></td>
      <td className="min-w-52">
        <div className="flex flex-wrap gap-1.5">
          {isAdmin && <Tag tone="go">Quản trị</Tag>}
          {ban ? <Tag tone="danger">Bị khóa</Tag> : !isAdmin && <span className="text-ink-2">Bình thường</span>}
        </div>
        {ban?.reason && <p className="mt-1 text-sm text-ink-2 wrap-anywhere">{ban.reason}</p>}
      </td>
      <td className="w-10 pr-0! [&>button]:-my-2">{children}</td>
    </tr>
  );
}
