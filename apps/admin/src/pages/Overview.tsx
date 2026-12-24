import type { AdminOverviewDto, AttentionDto } from '@vr/core';
import { CalendarX2, CircleCheck, ClockAlert, CloudAlert, EyeOff, FileX2, Hourglass, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Ago, ErrorState, Loading, PageHeader, RefreshFailed } from '../components/ui';
import { dateTime } from '../lib/format';
import { attentionNotice, auditAction, unreadableNotice, type Notice } from '../lib/labels';
import { useOverview } from '../lib/queries';

/** A line of the sheet: what it is about on the left, what there is to say on the right. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-x-8 gap-y-2 border-t border-hairline py-5 lg:grid-cols-[11rem_1fr]">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const ICONS: Record<AttentionDto['kind'], [LucideIcon, tone: string]> = {
  no_timetable: [CalendarX2, 'text-danger'],
  demo_clock: [ClockAlert, 'text-warn'],
  source_failing: [CloudAlert, 'text-danger'],
  source_stale: [Hourglass, 'text-warn'],
  timetable_rejected: [FileX2, 'text-warn'],
};

/** Text with its commands between backticks. */
const withCommands = (text: string) =>
  text.split('`').map((part, i) => (i % 2 ? <code key={i} className="rounded-sm border border-hairline bg-surface px-1.5 py-0.5 text-sm text-ink">{part}</code> : part));

function NoticeRow({ icon: [Icon, tone], notice: { title, detail, todo } }: { icon: [LucideIcon, string]; notice: Notice }) {
  return (
    <li className="flex gap-3 border-hairline py-4 not-first:border-t first:pt-0 last:pb-0">
      <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${tone}`} />
      <div className="flex max-w-[75ch] min-w-0 flex-col gap-1">
        <p className="font-medium">{title}</p>
        {detail.map((line) => <p key={line} className="text-ink-2 wrap-anywhere">{line}</p>)}
        <p className="text-ink-2">{withCommands(todo)}</p>
      </div>
    </li>
  );
}

function Attention({ attention, unreadable }: Pick<AdminOverviewDto, 'attention' | 'unreadable'>) {
  const n = attention.length + (unreadable.length > 0 ? 1 : 0);
  if (n === 0) {
    return (
      <Section title="Cần xử lý">
        <p className="flex items-center gap-3">
          <CircleCheck aria-hidden className="size-5 shrink-0 text-go" />
          Không có việc cần xử lý.
        </p>
      </Section>
    );
  }
  return (
    <Section title={`Cần xử lý (${n})`}>
      <ul>
        {attention.map((item) => (
          <NoticeRow key={'sourceId' in item ? `${item.kind} ${item.sourceId}` : item.kind} icon={ICONS[item.kind]} notice={attentionNotice(item)} />
        ))}
        {unreadable.length > 0 && <NoticeRow icon={[EyeOff, 'text-danger']} notice={unreadableNotice(unreadable)} />}
      </ul>
    </Section>
  );
}

const Unread = () => <p className="text-danger">Không đọc được.</p>;

function Figure({ n, tone = '', children }: { n: number; tone?: string; children: string }) {
  return (
    <li className={n > 0 ? tone : 'text-ink-2'}>
      <span className="font-semibold">{n}</span> {children}
    </li>
  );
}

function Running({ live }: Pick<AdminOverviewDto, 'live'>) {
  return (
    <Section title="Đang chạy">
      {live ? (
        <ul className="flex flex-wrap gap-x-8 gap-y-1">
          <Figure n={live.onLine}>tàu trên đường</Figure>
          <Figure n={live.delayed} tone="text-warn">chậm</Figure>
          <Figure n={live.stopped} tone="text-danger">đang dừng</Figure>
          <Figure n={live.incidents} tone="text-danger">sự cố</Figure>
        </ul>
      ) : (
        <Unread />
      )}
    </Section>
  );
}

function Sources({ sources, unread }: Pick<AdminOverviewDto, 'sources'> & { unread: boolean }) {
  return (
    <Section title="Dữ liệu">
      <ul className="flex flex-col gap-1">
        {sources.map(({ id, name, enabled, lastSuccessAt }) => (
          <li key={id}>
            {name}:{' '}
            <span className={unread && enabled ? 'text-danger' : 'text-ink-2'}>
              {!enabled && 'đang tắt'}
              {!enabled && lastSuccessAt && ', '}
              {lastSuccessAt ? <>lấy được <Ago at={lastSuccessAt} /></> : enabled && (unread ? 'không đọc được' : 'chưa lấy được lần nào')}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Recent({ recent, unread }: Pick<AdminOverviewDto, 'recent'> & { unread: boolean }) {
  return (
    <Section title="Thao tác gần đây">
      {unread ? (
        <Unread />
      ) : recent.length === 0 ? (
        <p className="text-ink-2">Chưa có thao tác nào.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {recent.map(({ id, at, action, target }) => (
            <li key={id} className="grid gap-x-4 sm:grid-cols-[8rem_minmax(0,14rem)_minmax(0,1fr)]">
              <span className="text-ink-2"><Ago at={at} /></span>
              <span>{auditAction(action)}</span>
              <span className="wrap-anywhere">{target?.label}</span>
            </li>
          ))}
        </ul>
      )}
      <Link to="/audit" className="mt-3 inline-block font-medium text-go underline underline-offset-4">Xem toàn bộ nhật ký</Link>
    </Section>
  );
}

export function Overview() {
  const { data, error, dataUpdatedAt, refetch } = useOverview();
  const retry = () => void refetch();
  if (!data) {
    return (
      <>
        <PageHeader title="Tổng quan" />
        {error ? <ErrorState error={error} onRetry={retry} /> : <Loading />}
      </>
    );
  }
  return (
    <>
      <PageHeader title="Tổng quan" description={`Số liệu lúc ${dateTime(new Date(dataUpdatedAt).toISOString())}, tự làm mới mỗi 30 giây.`} />
      {error && <RefreshFailed error={error} at={dataUpdatedAt} onRetry={retry} />}
      <Attention attention={data.attention} unreadable={data.unreadable} />
      <Running live={data.live} />
      <Sources sources={data.sources} unread={data.unreadable.includes('sources')} />
      <Recent recent={data.recent} unread={data.unreadable.includes('audit')} />
    </>
  );
}
