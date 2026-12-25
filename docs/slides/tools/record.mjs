// Videos of the real web app and admin page, used the way a person would.
//   node record.mjs web|admin
// Needs the same servers as capture.mjs (see README.md). Writes ../video/<name>.mp4 and a few stills.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rows, saveList } from './list.mjs';
import { encode } from './video.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(HERE, '../../../packages/scraper/package.json'))('playwright');
const APP = process.env.APP ?? 'http://localhost:8108';
const API = process.env.API ?? 'http://localhost:3107';
const OPS_KEY = process.env.OPS_KEY ?? 'scratch-ops';
const SHOTS = join(HERE, '../anh-man-hinh');
const MINH = { name: 'Minh', email: 'minh@example.com', password: 'tau-bac-nam-2026' };
const ADMIN = { name: 'Quản trị viên', email: 'quantri@example.com', password: 'quan-tri-demo-2026' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// FAST=1 rehearses a script without the pauses, and writes no video.
const pace = process.env.FAST ? 0.25 : 1;

async function ops(path, body = {}) {
  const r = await fetch(`${API}/ops/scenario/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ops-key': OPS_KEY }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ops ${path}: ${r.status} ${await r.text()}`);
}

/** Creates a fake account and confirms its email with the code the API prints (development only). */
async function account({ name, email, password }, confirm = true) {
  const post = (path, data) => fetch(`${API}/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: APP }, body: JSON.stringify(data) });
  const r = await post('sign-up/email', { name, email, password });
  if (!r.ok) throw new Error(`sign-up ${email}: ${r.status} ${await r.text()}`);
  if (!confirm) return;
  await wait(400);
  const otp = readFileSync(process.env.API_LOG, 'utf8').match(/\b\d{6}\b/g)?.at(-1);
  const v = await post('email-otp/verify-email', { email, otp });
  if (!v.ok) throw new Error(`verify ${email}: ${v.status} ${await v.text()}`);
}

// ---- a person at the screen
/** The browser records no pointer, so one is drawn where the mouse really is. */
function drawPointer() {
  const add = () => {
    if (document.getElementById('__ptr')) return;
    const d = document.createElement('div');
    d.id = '__ptr';
    d.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px)';
    d.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30" style="display:block;filter:drop-shadow(0 1px 2px #0006)"><path d="M3 2v22l6-5 4 9 4-2-4-9h8z" fill="#111" stroke="#fff" stroke-width="2"/></svg>';
    document.documentElement.append(d);
    addEventListener('mousemove', (e) => { d.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
    addEventListener('mousedown', (e) => {
      const c = document.createElement('div');
      c.style.cssText = `position:fixed;left:${e.clientX - 20}px;top:${e.clientY - 20}px;width:40px;height:40px;border-radius:50%;background:#C0203455;border:2px solid #C02034;z-index:2147483646;pointer-events:none`;
      document.documentElement.append(c);
      c.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.3)', opacity: 0 }], { duration: 550 }).onfinish = () => c.remove();
    }, true);
  };
  if (document.documentElement) add();
  addEventListener('DOMContentLoaded', add);
}

function person(page) {
  let at = { x: 700, y: 450 };
  const me = {
    async move(x, y) {
      const from = at;
      const dist = Math.hypot(x - from.x, y - from.y);
      const steps = Math.max(8, Math.round((pace * Math.min(900, 250 + dist * 0.7)) / 16));
      const bend = Math.min(60, dist * 0.08);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
        await page.mouse.move(from.x + (x - from.x) * k, from.y + (y - from.y) * k - Math.sin(Math.PI * k) * bend);
        await wait(12);
      }
      at = { x, y };
    },
    async over(target) {
      const el = target.first();
      await el.waitFor({ timeout: 15_000 });
      await el.scrollIntoViewIfNeeded();
      const b = await el.boundingBox();
      await me.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
    },
    async click(target, after = 1100) {
      await me.over(target);
      await wait(220);
      await page.mouse.down();
      await wait(70);
      await page.mouse.up();
      await wait(after * pace);
    },
    async type(text) {
      for (const c of text) {
        await page.keyboard.type(c);
        await wait((60 + Math.random() * 90) * pace);
      }
      await wait(500);
    },
    async scroll(dy, after = 900) {
      const n = Math.max(10, Math.round(Math.abs(dy) / 22));
      for (let i = 0; i < n; i++) {
        await page.mouse.wheel(0, (dy / n) * (Math.PI / 2) * Math.sin(Math.PI * ((i + 0.5) / n)));
        await wait(22);
      }
      await wait(after);
    },
    read: (ms) => wait(ms * pace),
  };
  return me;
}

async function film(name, size, start, script) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
  await ctx.addInitScript(drawPointer);
  await ctx.addInitScript(() => localStorage.getItem('vr.mapBase') ?? localStorage.setItem('vr.mapBase', 'street'));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => console.log('  PAGEERROR', e.message));
  await page.goto(start);
  await page.waitForLoadState('networkidle').catch(() => {});
  await wait(1200);

  const dir = join(tmpdir(), `vr-${name}-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  const frames = [];
  const cdp = await ctx.newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, t: metadata.timestamp });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: size.width, maxHeight: size.height, everyNthFrame: 1 });
  const chapters = [];
  const chapter = (title) => { chapters.push({ title, t: Date.now() / 1000 }); console.log('  ', title); };
  const still = async (file, caption) => {
    await page.evaluate(() => { document.getElementById('__ptr').style.visibility = 'hidden'; });
    mkdirSync(dirname(join(SHOTS, file)), { recursive: true });
    await page.screenshot({ path: join(SHOTS, file) });
    rows.set(file, [caption, process.env.SOURCE ?? 'main']);
    saveList();
    await page.evaluate(() => { document.getElementById('__ptr').style.visibility = ''; });
  };
  let failed;
  try {
    await script(page, person(page), chapter, still);
    await wait(1200);
  } catch (e) {
    failed = e;
    await page.screenshot({ path: join(tmpdir(), `vr-${name}-failed.png`) });
    console.log('  see', join(tmpdir(), `vr-${name}-failed.png`));
  }
  const end = Date.now() / 1000;
  await cdp.send('Page.stopScreencast').catch(() => {});
  await browser.close();
  if (!failed && pace === 1) encode({ frames, chapters, end, out: join(HERE, `../video/${name}.mp4`), size });
  rmSync(dir, { recursive: true, force: true });
  if (failed) throw failed;
}

// ---- the web app, on a laptop
async function web() {
  await ops('reset');
  await ops('start', { id: 'hai-van' });
  await ops('next'); // 12:32, SE1 is 10 minutes late
  await film('web-app', { width: 1280, height: 800 }, APP, async (page, me, chapter, still) => {
    const button = (name) => page.getByRole('button', { name });
    const tab = (name) => page.getByRole('link', { name }).or(page.getByRole('tab', { name })).first();
    chapter('Mở ứng dụng lần đầu');
    await me.read(1200);
    await me.click(button('Tiếp tục'), 2200);
    await me.click(button('Bắt đầu'), 1500);
    chapter('Đăng nhập');
    await me.click(button('Tiếp tục với email'));
    await me.click(page.getByRole('textbox', { name: 'Email' }), 300);
    await me.type(MINH.email);
    await me.click(page.getByRole('textbox', { name: 'Mật khẩu' }), 300);
    await me.type(MINH.password);
    await me.click(button('Đăng nhập'), 2500);
    chapter('Tìm tàu: gõ tên ga không dấu');
    await me.click(button(/^Từ/));
    await me.type('danang');
    await me.click(button(/^Đà Nẵng/));
    await me.click(button(/^Đến/));
    await me.type('sai gon');
    await me.click(button(/^Sài Gòn/));
    await me.click(button(/^Ngày đi/));
    await me.click(page.getByText(tomorrow(), { exact: true }));
    await still('16-web-app/trang-chu.png', 'Bản web trên máy tính: trang chủ');
    await me.click(button('Tìm tàu'), 2500);
    chapter('So sánh các chuyến');
    await me.move(700, 500);
    await me.scroll(520);
    await still('16-web-app/ket-qua.png', 'Bản web trên máy tính: so sánh các chuyến Đà Nẵng → Sài Gòn');
    await me.click(button(/SE1[ ,.]/), 2500);
    chapter('Xem chi tiết và theo dõi chuyến SE1');
    await me.read(800);
    await me.move(700, 520);
    await me.scroll(600, 1500);
    await me.scroll(-600);
    await me.click(button('Theo dõi chuyến này'), 1500);
    await still('16-web-app/chi-tiet-tau.png', 'Bản web trên máy tính: chi tiết tàu SE1, đang theo dõi');
    chapter('Có sự cố: nhận thông báo (dữ liệu mô phỏng)');
    await ops('next');
    await me.read(2600);
    await me.click(page.getByText(/Cây đổ chắn đường/), 2200);
    await me.move(700, 520);
    await me.scroll(420, 1600);
    chapter('Xem tàu chạy trên bản đồ');
    await me.scroll(-420);
    await me.click(button('Xem trên bản đồ'), 5000);
    await still('16-web-app/ban-do.png', 'Bản web trên máy tính: bản đồ, SE1 dừng ở đèo Hải Vân (mô phỏng)');
    await me.click(page.getByRole('textbox').first(), 300);
    await me.type('SE3');
    await me.click(button(/^SE3,/), 3500);
    await me.click(button('Bám theo'), 4500);
    await ops('next');
    await ops('next'); // 13:06: the crew gives a time for the reopening
    chapter('Hỏi Bol bằng lời thường');
    await me.click(tab('Hỏi Bol'), 1200);
    await me.click(page.getByPlaceholder(/^Hỏi về tàu/), 300);
    await me.type('SE1 đang ở đâu, bao giờ tới Đà Nẵng?');
    await me.click(page.getByRole('button', { name: 'Gửi', exact: true }), 1500);
    await page.getByRole('button', { name: 'Dừng', exact: true }).waitFor({ state: 'detached', timeout: 45_000 });
    await me.read(4500);
    await still('16-web-app/hoi-bol.png', 'Bản web trên máy tính: Bol trả lời SE1 đang ở đâu');
    chapter('Muốn mua vé: dẫn sang dsvn.vn');
    await me.click(page.getByText('SE1', { exact: true }).last(), 2000);
    await me.click(button('Đặt vé trên dsvn.vn'), 3500);
  });
  await ops('reset');
}
/** The demo clock runs on the day after today. */
const tomorrow = () => new Date(Date.now() + 7 * 36e5 + 864e5).toISOString().slice(5, 10).split('-').reverse().join('/');

// ---- the admin page
const PEOPLE = ['Nguyễn Thu An', 'Trần Quốc Bảo', 'Lê Minh Châu', 'Phạm Gia Duy', 'Hoàng Ngọc Hà', 'Vũ Đức Huy', 'Đặng Mai Lan', 'Bùi Tuấn Minh', 'Ngô Thanh Nga', 'Đỗ Hải Phong', 'Emma Wilson', 'Lý Hồng Quân'];
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/ /g, '.');
async function admin() {
  await ops('reset');
  await ops('start', { id: 'hai-van' });
  await ops('next');
  await ops('next');
  await film('admin', { width: 1280, height: 800 }, `${API}/admin`, async (page, me, chapter, still) => {
    const button = (name) => page.getByRole('button', { name });
    chapter('Đăng nhập trang quản trị');
    await me.click(page.getByRole('textbox', { name: 'Email' }), 300);
    await me.type(ADMIN.email);
    await me.click(page.getByLabel('Mật khẩu'), 300);
    await me.type(ADMIN.password);
    await still('17-admin/dang-nhap.png', 'Trang quản trị: đăng nhập');
    await me.click(button('Đăng nhập'), 3000);
    chapter('Tổng quan: việc cần xử lý, tàu đang chạy, dữ liệu');
    await me.over(page.getByText(/^Cần xử lý/));
    await me.read(1500);
    await me.over(page.getByText('Đang chạy', { exact: true }));
    await me.read(1500);
    await still('17-admin/tong-quan.png', 'Trang quản trị: việc cần xử lý, tàu đang chạy, dữ liệu');
    await me.scroll(400, 1500);
    chapter('Tìm tài khoản, gõ không dấu cũng được');
    await me.click(page.getByRole('link', { name: 'Tài khoản' }), 2000);
    await still('17-admin/tai-khoan.png', 'Trang quản trị: danh sách tài khoản (giả)');
    await me.click(page.getByRole('searchbox').or(page.getByLabel(/^Tìm theo tên/)), 300);
    await me.type('hai phong');
    await me.read(1500);
    chapter('Khóa một tài khoản, phải ghi lý do');
    await me.click(button('Thao tác với Đỗ Hải Phong'), 900);
    await me.click(page.getByRole('menuitem', { name: 'Khóa…' }), 1200);
    await me.click(page.getByLabel('Lý do'), 300);
    await me.type('Gửi quá nhiều yêu cầu trong một phút');
    await still('17-admin/khoa-tai-khoan.png', 'Trang quản trị: khóa tài khoản phải ghi lý do');
    await me.click(button('Khóa tài khoản'), 2800);
    chapter('Mở khóa lại');
    await me.click(button('Thao tác với Đỗ Hải Phong'), 900);
    await me.click(page.getByRole('menuitem', { name: 'Mở khóa' }), 2800);
    chapter('Nhật ký: ai đã làm gì, lúc nào');
    await me.click(page.getByRole('link', { name: 'Nhật ký' }), 3500);
    await still('17-admin/nhat-ky.png', 'Trang quản trị: nhật ký thao tác');
  });
  await ops('reset');
}

const what = process.argv[2];
if (what === 'accounts') {
  await account(MINH);
  await account(ADMIN);
  for (const [i, name] of PEOPLE.entries()) await account({ name, email: `${plain(name)}@example.com`, password: `mat-khau-demo-${i}` }, i % 5 !== 4);
} else if (what === 'web') await web();
else if (what === 'admin') await admin();
else throw new Error('accounts | web | admin');
