/** What the operator CLIs share: the `/ops/*` address and key, and the messages when a call fails. */

const API_URL = (process.env.API_URL || 'http://localhost:3000').replace(/\/+$/, '');
const OPS_KEY = process.env.OPS_KEY ?? '';

export function fail(message: string): never {
  console.error(`Lỗi (error): ${message}`);
  process.exit(1);
}

export function requireOpsKey(): void {
  if (!OPS_KEY) fail('thiếu OPS_KEY (missing OPS_KEY): đặt nó trong apps/api/.env hoặc biến môi trường, giống khoá của API.');
}

/** Calls `/ops/<path>` and gives the JSON, or ends the process. `explain` words the error codes that the CLI knows. */
export async function callOps(
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  explain: (code: string, message: string) => string | undefined,
): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/ops/${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-ops-key': OPS_KEY },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    fail(`không kết nối được API tại ${API_URL} (API unreachable). Chạy \`pnpm dev\` trước (start the API first).`);
  }
  const json: any = await res.json().catch(() => ({}));
  if (res.ok) return json;
  const code: string = json?.error?.code ?? `HTTP_${res.status}`;
  const message: string = json?.error?.message ?? res.statusText;
  if (res.status === 401) fail('OPS_KEY sai (wrong OPS_KEY): khoá ở CLI phải trùng với khoá của API.');
  const explained = explain(code, message);
  if (explained) fail(explained);
  if (res.status === 404) fail('API chưa bật /ops (ops disabled): đặt OPS_KEY trong apps/api/.env rồi khởi động lại API.');
  fail(`${code}: ${message}`);
}
