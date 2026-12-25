/** The Vietnamese for what the API answers with a word of its own. */
import { formatVnPhone, type AdminAccountDto, type AttentionDto, type AuditAction, type AuditEntryDto, type OverviewPart, type SignInMethod } from '@vr/core';
import { ago, dateTime } from './format';

export const METHODS: Record<SignInMethod, string> = { password: 'Mật khẩu', google: 'Google', phone: 'Số điện thoại' };

/** What to call an account in a sentence. */
export const nameOf = ({ name, email, phone }: AdminAccountDto): string => name.trim() || email || (phone ? formatVnPhone(phone) : 'tài khoản không tên');

const ACTIONS: Record<AuditAction, string> = {
  'account.revoke_sessions': 'Đăng xuất khỏi mọi thiết bị',
  'account.ban': 'Khóa tài khoản',
  'account.unban': 'Mở khóa tài khoản',
  'account.delete': 'Xóa tài khoản',
};
/** An action that a newer server has added is shown as it is. */
export const auditAction = (action: string): string => (ACTIONS as Record<string, string>)[action] ?? action;

export const auditDetail = (detail: AuditEntryDto['detail']): string =>
  Object.entries(detail)
    .map(([key, value]) => {
      if (key === 'reason') return `Lý do: ${value}`;
      if (key === 'sessions') return `${value} phiên đăng nhập`;
      return `${key}: ${value}`;
    })
    .join(', ');

const PARTS: Record<OverviewPart, string> = {
  trains: 'danh sách tàu',
  live: 'tình trạng chạy tàu',
  sources: 'các lần tải dữ liệu',
  timetable: 'phiên bản giờ tàu',
  audit: 'nhật ký',
};
const list = new Intl.ListFormat('vi');

/** `todo` has its commands between backticks. */
export type Notice = { title: string; detail: string[]; todo: string };

export const unreadableNotice = (parts: OverviewPart[]): Notice => ({
  title: `Không đọc được ${list.format(parts.map((part) => PARTS[part] ?? part))}.`,
  detail: ['Có thể còn việc cần xử lý mà trang này chưa biết.'],
  todo: 'Xem lỗi ở cửa sổ đang chạy `pnpm dev`.',
});

// The reasons of apps/api/src/ingest/timetable.ts, and those of plausibility.ts about one train.
const REASONS: Record<string, string> = {
  bad_format: 'Dữ liệu tải về không đúng định dạng.',
  empty: 'Bảng giờ tải về không có tàu hoặc ga nào.',
  too_few_trains: 'Bảng giờ tải về có quá ít tàu.',
  not_confirmed: 'Thay đổi này không được xác nhận: lần tải sau cho giờ tàu khác.',
};
const TRAIN_REASONS: [RegExp, (...parts: string[]) => string][] = [
  [/^origin changed$/, () => 'đổi ga đầu'],
  [/^terminus changed$/, () => 'đổi ga cuối'],
  [/^too few stops$/, () => 'mất hơn một nửa số ga dừng'],
  [/^origin day$/, () => 'có ngày xuất phát không phải ngày đầu của chuyến'],
  [/^speed$/, () => 'chạy nhanh hoặc chậm bất thường'],
  [/^no time between (\S+) and (\S+)$/, (from, to) => `không mất phút nào từ ga ${from} đến ga ${to}`],
  [/^leg (\S+) to (\S+) too long$/, (from, to) => `chạy quá lâu từ ga ${from} đến ga ${to}`],
];

/** Why a timetable was refused. A reason not known here is shown as it is. */
export function rejectReason(reason: string | null): string {
  if (reason === null) return 'Không rõ lý do.';
  const known = REASONS[reason];
  if (known) return known;
  const [, word, rest = ''] = /^(\w+):(.+)$/s.exec(reason) ?? [];
  if (word === 'unknown_station') return `Có ga lạ, chưa có trong dữ liệu: mã ${rest}.`;
  if (word === 'invalid') return `Dữ liệu tải về có chỗ sai: ${rest}.`;
  if (word === 'implausible') {
    const [, train, problem = ''] = /^(\S+) (.+)$/.exec(rest) ?? [];
    for (const [pattern, text] of TRAIN_REASONS) {
      const found = pattern.exec(problem);
      if (found) return `Tàu ${train} ${text(...found.slice(1))}.`;
    }
  }
  return reason;
}

const NEEDS_KEY = '(cần OPS_KEY trong apps/api/.env)';
const INGEST_STATUS = `Xem chi tiết: chạy \`pnpm ingest status\` ${NEEDS_KEY}.`;

export function attentionNotice(item: AttentionDto): Notice {
  switch (item.kind) {
    case 'no_timetable':
      return {
        title: 'Chưa có giờ tàu, hành khách không tra cứu được chuyến nào.',
        detail: [],
        todo: 'Tắt máy chủ, chạy `pnpm db:seed`, rồi bật lại.',
      };
    case 'demo_clock':
      return {
        title: 'Đồng hồ demo đang bật, hành khách đang thấy giờ demo.',
        detail: [`Giờ demo là ${dateTime(item.demoNow)}, đặt từ ${dateTime(item.since)} theo giờ thật.`],
        todo: `Để xóa kịch bản và về giờ thật, chạy \`pnpm demo reset\` ${NEEDS_KEY}.`,
      };
    case 'source_failing':
      return {
        title: `Tải dữ liệu từ “${item.name}” bị lỗi ${item.failures} lần liên tiếp.`,
        detail: [
          ...(item.lastAttemptAt ? [`Lần thử gần nhất: ${ago(item.lastAttemptAt)}.`] : []),
          ...(item.lastError ? [`Lỗi: ${item.lastError}`] : []),
        ],
        todo: INGEST_STATUS,
      };
    case 'source_stale':
      return {
        title: `Dữ liệu từ “${item.name}” đã cũ.`,
        detail: [`Lần tải được gần nhất: ${ago(item.lastSuccessAt)}.`],
        todo: INGEST_STATUS,
      };
    case 'timetable_rejected':
      return {
        title: 'Giờ tàu mới tải về không dùng được, giờ tàu hiện tại vẫn giữ nguyên.',
        detail: [rejectReason(item.reason), `Thấy lần cuối: ${ago(item.lastSeenAt)}.`],
        todo: INGEST_STATUS,
      };
  }
}
