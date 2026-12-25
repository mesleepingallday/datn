import type { AuditEntryDto } from '@vr/core';
import { useEffect, useRef } from 'react';
import { Button, EmptyState, ErrorState, Loading, PageHeader, RefreshFailed } from '../components/ui';
import { errorText } from '../lib/api';
import { dateTime } from '../lib/format';
import { auditAction, auditDetail } from '../lib/labels';
import { useAudit } from '../lib/queries';

export function AuditLog() {
  const { data, error, dataUpdatedAt, refetch, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } = useAudit();
  const entries = data?.pages.flatMap((page) => page.entries) ?? [];

  const body = useRef<HTMLTableSectionElement>(null);
  /** How many entries there were when "Xem thêm" was pressed. */
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (shown.current === null || entries.length <= shown.current) return;
    // The button moves down or goes away, so the focus goes to the first new entry.
    (body.current?.rows[shown.current])?.focus();
    shown.current = null;
  }, [entries.length]);

  function more() {
    shown.current = entries.length;
    void fetchNextPage();
  }

  return (
    <>
      <PageHeader title="Nhật ký" description="Mới nhất ở trên. Email và số điện thoại của người dùng được che bớt." />
      {!data ? (
        error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Loading />
      ) : (
        <>
          {error && !isFetchNextPageError && <RefreshFailed error={error} at={dataUpdatedAt} onRetry={() => void refetch()} />}
          {entries.length === 0 ? (
            <EmptyState title="Chưa có thao tác nào">Khi bạn khóa, mở khóa, đăng xuất hoặc xóa một tài khoản, việc đó được ghi ở đây.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="text-sm text-ink-2">
                  <tr className="border-b border-hairline *:py-2 *:pr-6 *:font-medium last:*:pr-0">
                    <th scope="col">Lúc</th>
                    <th scope="col">Người làm</th>
                    <th scope="col">Thao tác</th>
                    <th scope="col">Đối tượng</th>
                    <th scope="col">Chi tiết</th>
                  </tr>
                </thead>
                <tbody ref={body}>
                  {entries.map((entry) => <EntryRow key={entry.id} entry={entry} />)}
                </tbody>
              </table>
            </div>
          )}
          {isFetchNextPageError && <p role="alert" className="mt-4 text-danger">{errorText(error)}</p>}
          {hasNextPage && <Button className="mt-4" busy={isFetchingNextPage} onClick={more}>Xem thêm</Button>}
        </>
      )}
    </>
  );
}

function EntryRow({ entry: { at, actorEmail, action, target, detail } }: { entry: AuditEntryDto }) {
  return (
    <tr tabIndex={-1} className="border-b -outline-offset-2 border-hairline *:py-3 *:pr-6 *:align-top">
      <td className="whitespace-nowrap"><time dateTime={at}>{dateTime(at)}</time></td>
      <td className="min-w-52 wrap-anywhere">{actorEmail}</td>
      <td className="min-w-40">{auditAction(action)}</td>
      <td className="min-w-52 wrap-anywhere">{target?.label}</td>
      <td className="max-w-100 min-w-40 text-ink-2 wrap-anywhere">{auditDetail(detail)}</td>
    </tr>
  );
}
