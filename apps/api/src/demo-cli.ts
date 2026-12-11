/**
 * Demo operator CLI for the scenario controls (`/ops/*`).
 *
 *   pnpm demo start [id]   reset, load the scenario (default hai-van), freeze the clock before step 1
 *   pnpm demo next         move the clock to the next step and send its notices
 *   pnpm demo reset        delete the scenario rows, clock back to real time
 *   pnpm demo status       where the scenario stands
 *
 * Reads OPS_KEY and API_URL (default http://localhost:3000) from env;
 * `apps/api/.env` is loaded if present.
 */
import { formatVnLocal } from '@vr/core';

type Step = { at: string; titleVi: string; titleEn: string };
type Notice = { id: string; kind: string; at: string; titleVi: string; titleEn?: string; trainCode?: string | null };

const API_URL = (process.env.API_URL || 'http://localhost:3000').replace(/\/+$/, '');
const OPS_KEY = process.env.OPS_KEY ?? '';
const USAGE = 'Cách dùng (usage): pnpm demo start [hai-van] | next | reset | status';

const hm = (iso: string) => formatVnLocal(new Date(iso)).slice(11);
const when = (iso: string) => formatVnLocal(new Date(iso));

function fail(message: string): never {
  console.error(`Lỗi (error): ${message}`);
  process.exit(1);
}

async function ops(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/ops/scenario/${path}`, {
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
  if (res.status === 401) fail('OPS_KEY sai (wrong OPS_KEY): khoá ở CLI phải trùng với khoá của API.');
  if (res.status === 404) fail('API chưa bật /ops (ops disabled): đặt OPS_KEY trong apps/api/.env rồi khởi động lại API.');
  if (code === 'NO_SCENARIO') fail('chưa có kịch bản (no scenario): chạy `pnpm demo start`.');
  if (code === 'SCENARIO_DONE') fail('kịch bản đã hết bước (scenario done): `pnpm demo reset` hoặc `pnpm demo start`.');
  fail(`${code}: ${json?.error?.message ?? res.statusText}`);
}

function printSteps(steps: Step[], mark = -1): void {
  steps.forEach((s, i) => {
    const pointer = i === mark ? '>' : ' ';
    console.log(`${pointer} ${String(i + 1).padStart(2)}. ${hm(s.at)}  ${s.titleVi} (${s.titleEn})`);
  });
}

function printNotices(notices: Notice[]): void {
  if (notices.length === 0) {
    console.log('  Không có thông báo (no notice).');
    return;
  }
  for (const n of notices) {
    const train = n.trainCode ? ` ${n.trainCode}` : '';
    console.log(`  • [${n.kind}${train}] ${n.titleVi}${n.titleEn ? ` (${n.titleEn})` : ''}`);
  }
}

async function main(): Promise<void> {
  const [cmd, arg] = process.argv.slice(2);
  if (!cmd || !['start', 'next', 'reset', 'status'].includes(cmd)) fail(`lệnh không hợp lệ (unknown command) ${cmd ?? ''}\n${USAGE}`);
  if (!OPS_KEY) fail('thiếu OPS_KEY (missing OPS_KEY): đặt nó trong apps/api/.env hoặc biến môi trường, giống khoá của API.');

  if (cmd === 'start') {
    const r = await ops('POST', 'start', { id: arg ?? 'hai-van' });
    console.log(`Đã bắt đầu kịch bản (scenario started): ${r.epoch}`);
    console.log(`Đồng hồ dừng ở (clock frozen at) ${when(r.clockStart)}. ${r.steps.length} bước (steps):`);
    printSteps(r.steps);
    console.log('Tiếp theo (next): pnpm demo next');
  } else if (cmd === 'next') {
    const r = await ops('POST', 'next');
    console.log(`Bước (step) ${hm(r.now)}: ${r.step.titleVi} (${r.step.titleEn})`);
    console.log(`Đồng hồ (clock): ${when(r.now)}`);
    console.log(`Thông báo đã gửi (notices sent): ${r.notices.length}`);
    printNotices(r.notices);
  } else if (cmd === 'reset') {
    const r = await ops('POST', 'reset');
    console.log(`Đã xoá kịch bản, đồng hồ về giờ thật (reset, clock on real time): ${when(r.now)}`);
  } else {
    const r = await ops('GET', 'status');
    if (!r.epoch) {
      console.log(`Không có kịch bản (no scenario). Đồng hồ (clock): ${when(r.now)}${r.demo ? ' (demo)' : ''}`);
      return;
    }
    console.log(`Kịch bản (scenario): ${r.epoch}`);
    console.log(`Đồng hồ (clock): ${when(r.now)}${r.speed === 0 ? ' — đang dừng (frozen)' : ''}`);
    console.log(`Đã qua ${r.past.length}, còn lại ${r.remaining.length} bước (past / remaining steps):`);
    printSteps([...r.past, ...r.remaining], r.past.length);
  }
}

await main();
