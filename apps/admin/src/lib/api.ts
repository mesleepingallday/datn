/** A request that did not succeed. The message is for the console; `errorText` is for the page. */
export class ApiFailure extends Error {
  /** 0 when there was no answer. */
  readonly status: number;
  /** The server's code; `NETWORK` without an answer, `HTTP_<status>` when the answer has no code. */
  readonly code: string;

  constructor(status: number, code: string, message: string = code) {
    super(message);
    this.name = 'ApiFailure';
    this.status = status;
    this.code = code;
  }
}

type Init = { method?: 'GET' | 'POST'; body?: unknown };

/** Ours is `{ error: { code, message } }`, Better Auth's `{ code, message }`. */
function failureOf(status: number, body: unknown): ApiFailure {
  const outer = body as { error?: unknown } | null | undefined;
  const { code, message } = (outer?.error ?? outer ?? {}) as { code?: unknown; message?: unknown };
  return new ApiFailure(status, typeof code === 'string' ? code : `HTTP_${status}`, typeof message === 'string' ? message : undefined);
}

/** JSON from any path of this site. Throws only `ApiFailure`. */
export async function request<T>(path: string, { method = 'GET', body }: Init = {}): Promise<T> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    text = await res.text();
  } catch (err) {
    throw new ApiFailure(0, 'NETWORK', String(err));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    if (res.ok) throw new ApiFailure(res.status, 'BAD_ANSWER');
  }
  if (!res.ok) throw failureOf(res.status, json);
  return json as T;
}

/** The admin API: `path` comes after `/admin/api`, as in `api('/overview')`. */
export const api = <T>(path: string, init?: Init): Promise<T> => request<T>(`/admin/api${path}`, init);

const NO_SERVER = 'Không kết nối được máy chủ. Kiểm tra xem máy chủ có đang chạy không (pnpm dev), rồi thử lại.';

const TEXTS: Record<string, string> = {
  NETWORK: NO_SERVER,
  // From the proxy of `pnpm admin` when the API is stopped.
  HTTP_502: NO_SERVER,
  HTTP_504: NO_SERVER,
  NOT_FOUND: 'Máy chủ không mở trang quản trị. Kiểm tra ADMIN_EMAILS trong apps/api/.env, rồi khởi động lại máy chủ.',
  ADMIN_ORIGIN: 'Máy chủ từ chối yêu cầu từ địa chỉ này. Hãy mở trang quản trị bằng địa chỉ của chính máy chủ.',
  INVALID_ORIGIN: 'Máy chủ từ chối yêu cầu từ địa chỉ này. Hãy mở trang quản trị bằng địa chỉ của chính máy chủ.',
  AUTH_NOT_CONFIGURED: 'Máy chủ chưa bật tài khoản. Dòng “Accounts” máy chủ in ra khi khởi động nói rõ lý do.',
  UNAUTHENTICATED: 'Phiên đăng nhập không còn hiệu lực. Hãy đăng nhập lại.',
  ADMIN_ONLY: 'Tài khoản này không có quyền quản trị.',
  INVALID_BODY: 'Máy chủ không hiểu yêu cầu của trang này. Hãy tải lại trang rồi thử lại; nếu vẫn lỗi, chạy pnpm admin:build.',
  INVALID_QUERY: 'Máy chủ không hiểu yêu cầu của trang này. Hãy tải lại trang rồi thử lại; nếu vẫn lỗi, chạy pnpm admin:build.',

  INVALID_EMAIL: 'Email chưa đúng định dạng, ví dụ ten@example.com.',
  INVALID_EMAIL_OR_PASSWORD: 'Email hoặc mật khẩu không đúng.',
  EMAIL_NOT_VERIFIED: 'Email này chưa được xác minh. Đăng nhập bằng email trong ứng dụng hành khách, nhập mã được gửi tới, rồi quay lại đây.',
  BANNED_USER: 'Tài khoản này đã bị khóa nên không đăng nhập được.',

  ACCOUNT_NOT_FOUND: 'Tài khoản này không còn nữa. Có thể nó vừa bị xóa.',
  TARGET_IS_ADMIN: 'Đây là tài khoản quản trị nên không thao tác được.',
  ALREADY_BANNED: 'Tài khoản này đã bị khóa từ trước.',
  NOT_BANNED: 'Tài khoản này không bị khóa.',
  CONFIRM_MISMATCH: 'Nội dung xác nhận không khớp với tài khoản.',
};

/** What went wrong and what to do, for the operator. Never the server's own message. */
export function errorText(err: unknown): string {
  if (err instanceof ApiFailure) {
    const known = TEXTS[err.code];
    if (known) return known;
    if (err.status === 429) return 'Bạn thử quá nhiều lần. Hãy đợi một phút rồi thử lại.';
    if (err.status >= 500) return 'Máy chủ gặp lỗi. Xem nhật ký của máy chủ, rồi thử lại.';
  }
  return 'Có lỗi xảy ra. Hãy thử lại.';
}
