/**
 * Operator CLI for real-data ingestion (`/ops/ingest/*`). The API does the
 * work: PGlite allows only one process per database.
 *
 *   pnpm ingest status         every source, and the timetable versions
 *   pnpm ingest run <source>   fetch one source now, e.g. giotaugiave
 *
 * Reads OPS_KEY and API_URL (default http://localhost:3000) from env;
 * `apps/api/.env` is loaded if present.
 */
import { formatVnLocal, type TimetableDiff } from '@vr/core';
import { callOps, fail, requireOpsKey } from './ops-client';

type SourceStatus = {
  id: string;
  name: string;
  enabled: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  failures: number;
  nextRunAt: string | null;
  detail: string | null;
};
type Version = { fetchedAt: string; lastSeenAt: string; diff: TimetableDiff | null; rejectReason: string | null };
type Status = { sources: SourceStatus[]; timetable: Record<'active' | 'candidate' | 'rejected', Version | null> };

const USAGE = 'Cách dùng (usage): pnpm ingest status | run <source>';

const OUTCOMES: Record<string, string> = {
  unchanged: 'không đổi (unchanged)',
  candidate: 'có thay đổi, chờ lần tải sau xác nhận (candidate: a change, waiting for the next fetch to confirm it)',
  applied: 'đã áp dụng giờ tàu mới (applied)',
  skipped: 'bỏ qua vì đang chạy đồng hồ demo (skipped: the demo clock is on)',
};

const when = (iso: string | null) => (iso ? formatVnLocal(new Date(iso)) : 'chưa có (never)');
const outcome = (detail: string) => OUTCOMES[detail] ?? detail;

const ops = <T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> =>
  callOps(method, `ingest/${path}`, body, (code, message) => {
    if (code === 'UNKNOWN_SOURCE') return `không có nguồn này (unknown source). ${message}`;
    if (code === 'SOURCE_DISABLED') {
      return 'nguồn này đang tắt (source is off). Giờ tàu (timetable): đặt INGEST_TIMETABLE=on trong apps/api/.env rồi khởi động lại API.';
    }
    if (code === 'INGEST_FAILED') return `lần tải không thành công, dữ liệu giữ nguyên (fetch failed, data unchanged): ${message}`;
    return undefined;
  });

function printSource(s: SourceStatus): void {
  console.log(`${s.id} — ${s.name}: ${s.enabled ? 'bật (on)' : 'tắt (off)'}`);
  if (!s.enabled && !s.lastAttemptAt) return;
  console.log(`    Lần thử cuối (last attempt): ${when(s.lastAttemptAt)}; thành công (success): ${when(s.lastSuccessAt)}`);
  if (s.detail) console.log(`    Kết quả (outcome): ${outcome(s.detail)}`);
  if (s.lastError) console.log(`    Lỗi, ${s.failures} lần liên tiếp (error, failures in a row): ${s.lastError}`);
  if (s.nextRunAt) console.log(`    Lần tới (next run): ${when(s.nextRunAt)}`);
}

function printVersion(label: string, v: Version | null): void {
  if (!v) return;
  console.log(`  ${label}: tải lúc (fetched) ${when(v.fetchedAt)}, thấy lần cuối (last seen) ${when(v.lastSeenAt)}`);
  if (v.rejectReason) console.log(`    Lý do (reason): ${v.rejectReason}`);
  if (!v.diff) return;
  const { added, removed, changed } = v.diff;
  if (added.length > 0) console.log(`    Thêm tàu (trains added): ${added.join(', ')}`);
  if (removed.length > 0) console.log(`    Bỏ tàu (trains removed): ${removed.join(', ')}`);
  for (const { trainCode, stops } of changed) {
    const texts = stops.map((s) => `${s.stationCode} ${s.before ?? '—'} → ${s.after ?? '—'}`);
    console.log(`    Đổi giờ (changed) ${trainCode}: ${texts.join('; ')}`);
  }
}

async function main(): Promise<void> {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd !== 'status' && cmd !== 'run') fail(`lệnh không hợp lệ (unknown command) ${cmd ?? ''}\n${USAGE}`);
  if (cmd === 'run' && !arg) fail(`thiếu nguồn (missing source)\n${USAGE}`);
  requireOpsKey();

  if (cmd === 'run') {
    printSource(await ops<SourceStatus>('POST', 'run', { source: arg }));
    return;
  }
  const { sources, timetable } = await ops<Status>('GET', 'status');
  sources.forEach(printSource);
  console.log('Phiên bản giờ tàu (timetable versions):');
  if (!timetable.active && !timetable.candidate && !timetable.rejected) console.log('  chưa có (none yet)');
  printVersion('Đang dùng (active)', timetable.active);
  printVersion('Chờ xác nhận (candidate)', timetable.candidate);
  printVersion('Bị loại gần nhất (last rejected)', timetable.rejected);
}

await main();
