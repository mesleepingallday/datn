// Screenshots of the real web build for the Design Thinking deck.
//   node capture.mjs <source, e.g. "main@8ff4e63"> <group> [<group>...]
// Needs the web build on APP and its API on API (see README.md). Each group takes under a minute.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(HERE, '../../../packages/scraper/package.json'));
const { chromium } = require('playwright');

const APP = process.env.APP ?? 'http://localhost:8108';
const API = process.env.API ?? 'http://localhost:3107';
const OPS_KEY = process.env.OPS_KEY ?? 'scratch-ops';
const API_LOG = process.env.API_LOG; // the API prints the email code here (development only)
const SESSION = process.env.SESSION ?? 'session.json';
const OUT = join(HERE, '../anh-man-hinh');
const LIST = join(OUT, 'danh-sach.md');
const DEMO = { name: 'Minh', email: 'minh@example.com', password: 'tau-bac-nam-2026' };

const [, , source, ...groups] = process.argv;
const day = (offset) => new Date(Date.now() + 7 * 36e5 + offset * 864e5).toISOString().slice(0, 10);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the list file: one row per image, kept when other groups run
const rows = new Map();
if (existsSync(LIST)) {
  for (const line of readFileSync(LIST, 'utf8').split('\n')) {
    const m = line.match(/^\| \[(.+?)\]\(.+?\) \| (.+) \| (.+) \|$/);
    if (m) rows.set(m[1], [m[2], m[3]]);
  }
}
function saveList() {
  const body = [...rows].sort(([a], [b]) => a.localeCompare(b)).map(([f, [caption, src]]) => `| [${f}](${f}) | ${caption} | ${src} |`);
  writeFileSync(LIST, `# Ảnh màn hình của ứng dụng

Chụp tự động từ bản web của ứng dụng thật bằng \`docs/slides/tools/capture.mjs\`, không ghép và không sửa nội dung.
Giờ tàu là dữ liệu thật. Tàu chậm, tàu dừng, sự cố và vị trí trực tiếp là mô phỏng theo \`docs/demo/live-incident.md\`,
kể cả khi nhãn "Giờ demo" không nằm trong khung ảnh.
Ảnh mất mạng chụp trên bản web khi chặn dữ liệu tàu; phần kiểm tra đăng nhập vẫn có mạng, vì bản web cần máy chủ cho việc đó.
Tài khoản "Minh" là tài khoản giả.

| Ảnh | Nội dung | Nguồn |
|---|---|---|
${body.join('\n')}
`);
}

// ---- scenario controls
async function ops(path, body = {}) {
  const r = await fetch(`${API}/ops/scenario/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ops-key': OPS_KEY }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ops ${path}: ${r.status} ${await r.text()}`);
}
async function scenario(step) {
  await ops('reset');
  await ops('start', { id: 'hai-van' });
  for (let i = 0; i < step; i++) await ops('next');
}
const activeIncident = async () => (await (await fetch(`${API}/incidents?active=1`)).json())[0].id;
const run = (trainCode, serviceDate, fromCode, toCode) => ({ trainCode, serviceDate, fromCode, toCode, addedAt: new Date().toISOString() });

// ---- browser
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signUp() {
  const ctx = await browser.newContext();
  const post = async (path, data) => {
    const r = await ctx.request.post(`${API}/api/auth/${path}`, { data, headers: { origin: APP } });
    if (!r.ok()) throw new Error(`${path}: ${r.status()} ${await r.text()}`);
  };
  await post('sign-up/email', DEMO);
  await wait(800);
  const code = readFileSync(API_LOG, 'utf8').match(/\b\d{6}\b/g)?.at(-1);
  await post('email-otp/verify-email', { email: DEMO.email, otp: code });
  await ctx.storageState({ path: SESSION });
  await ctx.close();
}

/** A phone-size page, signed in unless `out`; `store` goes to localStorage before the app starts. */
async function open({ lang = 'vi', theme = 'light', size = { width: 390, height: 844 }, store = {}, out = false, intro = false, textScale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce', ...(out ? {} : { storageState: SESSION }) });
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, { 'vr.lang': lang, 'vr.theme': theme, 'vr.mapBase': 'street', ...(intro ? {} : { 'vr.onboarded': '1' }), ...store });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  p.on('pageerror', (e) => console.log('  PAGEERROR', e.message));
  p.visit = async (path, ms = 1500) => {
    await p.goto(APP + path);
    await p.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
    if (textScale !== 1) await p.evaluate(scaleText, textScale);
    await p.waitForTimeout(ms);
  };
  p.button = (name) => p.getByRole('button', { name }).first();
  /** Scrolls so that the text sits `top` px under the top of the screen. */
  p.scrollTo = async (text, top = 120) => {
    await p.getByText(text).first().evaluate((el, y) => {
      let s = el.parentElement;
      while (s && !(s.scrollHeight > s.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
      s?.scrollBy(0, el.getBoundingClientRect().top - y);
    }, top);
    await p.waitForTimeout(500);
  };
  p.shot = async (file, caption) => {
    await p.evaluate(() => document.fonts.ready);
    mkdirSync(dirname(join(OUT, file)), { recursive: true });
    await p.screenshot({ path: join(OUT, file) });
    rows.set(file, [caption, source]);
    console.log('  ', file);
  };
  p.done = () => ctx.close();
  return p;
}

/** Text scaled as the phone's own font-size setting does: every font size and line height grows. */
function scaleText(by) {
  const go = () => document.querySelectorAll('[dir=auto]').forEach((e) => {
    if (e.dataset.sc || e.parentElement.closest('[dir=auto]')) return;
    const c = getComputedStyle(e);
    e.dataset.sc = '1';
    const size = parseFloat(c.fontSize);
    const k = size >= 32 ? Math.min(by, 1.2) : by; // the app caps its large titles at 1.2
    e.style.fontSize = `${size * k}px`;
    if (c.lineHeight !== 'normal') e.style.lineHeight = `${parseFloat(c.lineHeight) * k}px`;
    // On a phone a time's fixed-width slot follows the font scale (src/lib/time-slot.ts); the web always reports 1.
    for (const slot of [e, e.parentElement]) {
      if (slot.dataset.slot || !slot.style.width.endsWith('px') || !/^(~|[\d:]*|—)$/.test(e.textContent)) continue;
      slot.dataset.slot = '1';
      slot.style.width = `${parseFloat(slot.style.width) * by}px`;
    }
  });
  go();
  new MutationObserver(go).observe(document.body, { childList: true, subtree: true });
}

async function ask(p, question) {
  await p.visit('/assistant');
  await p.getByRole('textbox').last().fill(question);
  await p.button('Gửi').click();
  await p.waitForTimeout(1500);
  await p.getByRole('button', { name: 'Dừng' }).waitFor({ state: 'detached', timeout: 45_000 });
  await p.waitForTimeout(1200);
}

const GROUPS = {
  async 'dang-ky'() {
    await signUp();
  },

  async 'tim-chuyen'() {
    await ops('reset');
    const p = await open({ store: { 'vr.recents': JSON.stringify([{ from: 'HNO', to: 'HUE' }, { from: 'DNA', to: 'SGO' }]) } });
    await p.visit('/');
    await p.getByRole('button', { name: /Hà Nội.*Huế/ }).first().click();
    await p.waitForTimeout(1200);
    await p.goBack();
    await p.waitForTimeout(1200);
    await p.shot('01-tim-chuyen/trang-chu.png', 'Trang chủ: chọn ga đi, ga đến, ngày; các chặng tìm gần đây');
    await p.getByRole('button', { name: /^Đến/ }).first().click();
    await p.waitForTimeout(800);
    await p.shot('01-tim-chuyen/chon-ga.png', 'Màn chọn ga: ga gần đây, ga lớn, rồi toàn tuyến');
    await p.getByRole('textbox').last().fill('danang');
    await p.waitForTimeout(600);
    await p.shot('01-tim-chuyen/chon-ga-khong-dau.png', 'Gõ "danang" không dấu vẫn ra ga Đà Nẵng');
    await p.getByRole('button', { name: /^Đà Nẵng/ }).first().click();
    await p.waitForTimeout(600);
    await p.getByRole('button', { name: /^Ngày đi/ }).first().click();
    await p.waitForTimeout(600);
    await p.shot('01-tim-chuyen/chon-ngay.png', 'Dải 14 ngày để chọn ngày đi');
    await p.done();
  },

  async 'so-sanh'() {
    await ops('reset');
    const p = await open();
    await p.visit(`/results?from=HNO&to=HUE&date=${day(1)}`);
    await p.shot('02-so-sanh/ket-qua.png', 'Hà Nội → Huế: giờ đi, giờ đến, thời gian chạy, nhãn "Nhanh nhất" và "Tàu đêm"');
    await p.mouse.move(195, 500);
    await p.mouse.wheel(0, 5000);
    await p.waitForTimeout(300);
    await p.mouse.move(5, 5);
    await p.waitForTimeout(400);
    await p.shot('02-so-sanh/ket-qua-cuoi.png', 'Cuối danh sách: lời giải thích dấu "~" là giờ ước tính');
    await scenario(9);
    await p.visit(`/results?from=DNA&to=SGO&date=${day(1)}`);
    await p.scrollTo('SE1', 330);
    await p.shot('02-so-sanh/tau-cham.png', 'Đà Nẵng → Sài Gòn trong kịch bản Hải Vân: tàu chậm có nhãn ngay ở danh sách');
    await p.done();
    await ops('reset');
  },

  async 'dong-thoi-gian'() {
    await ops('reset');
    const p = await open();
    await p.visit(`/train/SE1?from=HNO&to=HUE&service=${day(0)}`);
    await p.shot('03-dong-thoi-gian/chi-tiet-tau.png', 'Chi tiết tàu SE1, chặng Hà Nội → Huế');
    await p.scrollTo('Lịch trình', 60);
    await p.shot('03-dong-thoi-gian/cac-ga-dung.png', 'Các ga dừng với giờ, số km và vạch sang ngày mới');
    await p.done();
  },

  async 'trang-ga'() {
    await ops('reset');
    const p = await open();
    await p.visit('/station/DLE');
    await p.shot('04-trang-ga/ga-nho.png', 'Ga nhỏ Đồng Lê: các tàu dừng ở đây, chia theo hướng');
    await p.visit('/station/HUE');
    await p.scrollTo('Hướng Sài Gòn', 80);
    await p.shot('04-trang-ga/ga-hue.png', 'Ga Huế: danh sách tàu theo hướng Sài Gòn và Hà Nội');
    await p.done();
  },

  async 'bol-1'() {
    await ops('reset');
    const p = await open();
    await p.visit('/assistant');
    await p.shot('05-hoi-bol/man-chao.png', 'Màn chào của Bol với bốn câu hỏi gợi ý');
    await ask(p, 'Tối thứ Sáu có tàu nào đi Huế?');
    await p.shot('05-hoi-bol/toi-thu-sau.png', 'Hỏi "Tối thứ Sáu có tàu nào đi Huế?"');
    await p.done();
  },
  async 'bol-2'() {
    await scenario(4);
    const p = await open();
    await ask(p, 'SE1 đang ở đâu?');
    await p.shot('05-hoi-bol/se1-dang-o-dau.png', 'Hỏi "SE1 đang ở đâu?" lúc tàu dừng vì cây đổ (kịch bản Hải Vân)');
    await p.done();
    await ops('reset');
  },
  async 'bol-3'() {
    await ops('reset');
    const p = await open();
    await ask(p, 'Mua vé tàu SE1 đi Huế ở đâu?');
    await p.shot('13-dan-ve-dsvn/bol-mua-ve.png', 'Hỏi mua vé: Bol nói rõ ứng dụng không bán vé và dẫn sang dsvn.vn');
    await p.done();
  },

  async 'theo-doi'() {
    await scenario(1);
    const follows = [run('SE1', day(0), 'HUE', 'DNA'), run('SE3', day(1), 'HNO', 'VIN')];
    const p = await open({ store: { 'vr.follows': JSON.stringify(follows) } });
    await p.visit('/track');
    await p.shot('06-theo-doi/tab-theo-doi.png', 'Tab Theo dõi: chuyến đang theo dõi với tình trạng và giờ đến dự kiến');
    await p.visit(`/train/SE1?from=HUE&to=DNA&service=${day(0)}`);
    await p.shot('06-theo-doi/the-truc-tiep.png', 'Thẻ trực tiếp: tàu chậm, vị trí ước tính theo km, giờ đến dự kiến');
    await p.done();
    await ops('reset');
  },

  async 'su-co'() {
    await scenario(6);
    const id = await activeIncident();
    const p = await open({ store: { 'vr.follows': JSON.stringify([run('SE1', day(0), 'HUE', 'DNA')]) } });
    await p.visit(`/incident/${id}`);
    await p.shot('07-su-co/cac-giai-doan.png', 'Trang sự cố: bốn giai đoạn xử lý, vị trí và giờ thông tuyến dự kiến');
    await p.scrollTo(/^Tàu bị ảnh hưởng/, 90);
    await p.shot('07-su-co/tau-bi-anh-huong.png', 'Các chuyến bị ảnh hưởng và diễn biến theo giờ');
    await p.visit(`/train/SE1?from=HUE&to=DNA&service=${day(0)}`);
    await p.shot('07-su-co/tau-dang-dung.png', 'Chi tiết SE1 khi đang dừng vì sự cố, có lối sang trang sự cố');
    await p.done();
    await ops('reset');
  },

  async 'so-do-tuyen'() {
    await ops('reset');
    const p = await open();
    await p.visit('/map');
    await p.getByRole('tab', { name: 'Sơ đồ tuyến' }).click();
    await p.waitForTimeout(1200);
    await p.shot('08-ban-do/so-do-tuyen.png', 'Sơ đồ tuyến Bắc – Nam: các ga theo thứ tự với số km');
    await p.done();
  },

  async 'ai-cung-dung'() {
    await ops('reset');
    const trip = `/results?from=HNO&to=HUE&date=${day(1)}`;
    let p = await open({ lang: 'en' });
    await p.visit(trip);
    await p.shot('11-ai-cung-dung/tieng-anh.png', 'Danh sách chuyến bằng tiếng Anh');
    await p.done();
    p = await open({ theme: 'dark' });
    await p.visit(trip);
    await p.shot('11-ai-cung-dung/giao-dien-toi.png', 'Danh sách chuyến ở giao diện tối');
    await p.done();
    p = await open({ textScale: 1.3 });
    await p.visit('/station/DLE');
    await p.shot('11-ai-cung-dung/chu-phong-to.png', 'Trang ga với chữ phóng to 1,3 lần (mô phỏng cài đặt cỡ chữ của điện thoại)');
    await p.done();
    p = await open({ size: { width: 1280, height: 800 } });
    await p.visit('/map');
    await p.getByRole('tab', { name: 'Sơ đồ tuyến' }).click();
    await p.waitForTimeout(600);
    await p.getByRole('button', { name: /^Huế/ }).first().click();
    await p.waitForTimeout(1200);
    await p.shot('11-ai-cung-dung/may-tinh.png', 'Trên máy tính: thanh điều hướng bên trái, thẻ ga cạnh sơ đồ tuyến');
    await p.done();
  },

  async 'mo-dau'() {
    await ops('reset');
    let p = await open({ out: true, intro: true });
    await p.visit('/onboarding');
    await p.shot('12-mo-dau/ngon-ngu.png', 'Mở lần đầu: chọn ngôn ngữ');
    await p.button('Tiếp tục').click();
    await p.waitForTimeout(900);
    await p.shot('12-mo-dau/gioi-thieu-bol.png', 'Giới thiệu Bol: hỏi bằng lời, giờ từ lịch chính thức, không bán vé');
    await p.done();
    p = await open({ out: true });
    await p.visit('/auth');
    await p.shot('12-mo-dau/dang-nhap.png', 'Màn đăng nhập');
    await p.visit('/privacy');
    await p.shot('12-mo-dau/quyen-rieng-tu.png', 'Trang Quyền riêng tư');
    await p.done();
    p = await open();
    await p.visit('/settings/account');
    await p.shot('12-mo-dau/tai-khoan.png', 'Trang tài khoản của người dùng giả "Minh"');
    await p.done();
  },

  async 'dan-ve-dsvn'() {
    await ops('reset');
    const p = await open();
    await p.visit(`/train/SE1?from=HNO&to=HUE&service=${day(0)}`);
    await p.button('Đặt vé trên dsvn.vn').click();
    await p.waitForTimeout(900);
    await p.shot('13-dan-ve-dsvn/bang-huong-dan.png', 'Bảng hướng dẫn trước khi mở dsvn.vn: cần chọn chặng, ngày và tàu nào');
    await p.done();
  },

  async 'nhac-ra-ga'() {
    await scenario(1);
    const p = await open({ store: { 'vr.follows': JSON.stringify([run('SE1', day(0), 'DNA', 'SGO')]) } });
    await p.visit(`/train/SE1?from=DNA&to=SGO&service=${day(0)}`);
    await p.shot('09-nhac-ra-ga/chuyen-theo-doi.png', 'Đang theo dõi SE1, lên tàu ở Đà Nẵng: lúc này tàu còn cách ga, chưa tới lúc nhắc');
    await p.done();
    await scenario(9);
    const q = await open({ store: { 'vr.follows': JSON.stringify([run('SE1', day(0), 'DNA', 'SGO')]) } });
    await q.visit('/track', 0);
    await q.getByText(/SE1 rời Đà Nẵng/).first().waitFor({ timeout: 9000 });
    await q.waitForTimeout(700);
    await q.shot('09-nhac-ra-ga/loi-nhac.png', 'Lời nhắc ra ga, giờ đã cộng phần tàu chậm (kịch bản Hải Vân, giờ demo 13:52)');
    await q.done();
    await ops('reset');
  },
  async 'thong-bao'() {
    await scenario(1);
    const p = await open({ store: { 'vr.follows': JSON.stringify([run('SE1', day(0), 'HUE', 'DNA'), run('SE3', day(1), 'HNO', 'VIN')]) } });
    await p.visit('/track', 2000);
    await ops('next');
    await p.getByText(/SE1 đang dừng/).first().waitFor({ timeout: 8000 });
    await p.waitForTimeout(700);
    await p.shot('06-theo-doi/thong-bao.png', 'Thông báo trong ứng dụng khi chuyến đang theo dõi phải dừng');
    await p.done();
    await ops('reset');
  },

  // ---- features still in open pull requests: run on that branch's build and API
  async 'gui-chuyen'() {
    await scenario(1);
    const p = await open();
    await p.visit(`/train/SE1?from=HUE&to=DNA&service=${day(0)}`);
    await p.getByText('Gửi chuyến tàu').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(500);
    await p.shot('10-mat-mang-gui-chuyen/nut-gui.png', 'Nút "Gửi chuyến tàu" trên trang chi tiết tàu');
    await p.goto(`${API}/t/SE1?date=${day(0)}&from=HUE&to=DNA`);
    await p.waitForTimeout(500);
    await p.shot('10-mat-mang-gui-chuyen/trang-nguoi-nhan.png', 'Trang web người nhận thấy khi chưa cài ứng dụng');
    await p.done();
    await ops('reset');
  },

  async 'mat-mang'() {
    await ops('reset');
    const p = await open();
    const trip = `/results?from=HNO&to=HUE&date=${day(1)}`;
    const train = `/train/SE1?from=HNO&to=HUE&service=${day(0)}`;
    // The app saves what it has loaded at most every 2 s: stay longer than that on each screen.
    await p.visit(trip, 4000);
    await p.visit(train, 4000);
    await p.context().route(`${API}/**`, (r) => (r.request().url().includes('/api/auth/') ? r.continue() : r.abort('internetdisconnected')));
    await p.visit(trip, 9000);
    await p.shot('10-mat-mang-gui-chuyen/ket-qua-mat-mang.png', 'Mất mạng: danh sách chuyến đã xem vẫn hiện, kèm giờ của dữ liệu');
    await p.visit(train, 9000);
    await p.shot('10-mat-mang-gui-chuyen/chi-tiet-mat-mang.png', 'Mất mạng: chi tiết tàu đã xem vẫn hiện, kèm giờ của dữ liệu');
    await p.done();
  },

  async 'ban-do-1'() {
    await ops('reset');
    const p = await open();
    await mapReady(p);
    await p.shot('08-ban-do/toan-mang-luoi.png', 'Toàn mạng lưới 7 tuyến với các tàu đang chạy');
    await p.button(/Mở danh sách/).click();
    await p.waitForTimeout(700);
    await p.shot('08-ban-do/danh-sach-tau.png', 'Danh sách tàu và ga, tìm theo số hiệu');
    await p.getByRole('button', { name: /^SE\d+,/ }).first().click();
    await p.waitForTimeout(2500);
    await p.button('Bám theo').click();
    await p.waitForTimeout(4000);
    await p.shot('08-ban-do/bam-theo-tau.png', 'Bám theo một tàu: vị trí ước tính, ga dừng tiếp theo, tốc độ ước tính');
    await p.done();
  },
  async 'ban-do-2'() {
    await ops('reset');
    const p = await open();
    await mapReady(p);
    await p.button('Xem tàu ở giờ khác').click();
    await p.waitForTimeout(400);
    await p.getByRole('slider').focus();
    for (let i = 0; i < 5; i++) await p.keyboard.press('PageUp');
    await p.waitForTimeout(3500);
    await p.shot('08-ban-do/gio-khac.png', 'Kéo thanh thời gian để xem tàu ở giờ khác trong ngày');
    await p.done();
  },
  async 'ban-do-3'() {
    await ops('reset');
    const p = await open({ size: { width: 1280, height: 800 } });
    await mapReady(p);
    await p.shot('08-ban-do/may-tinh.png', 'Bản đồ trên máy tính: danh sách tàu cạnh bản đồ');
    await p.done();
  },
};

async function mapReady(p) {
  await p.visit('/map', 0);
  await p.waitForSelector('.maplibregl-canvas');
  await p.waitForTimeout(7000);
}

try {
  for (const g of groups) {
    console.log(g);
    if (!GROUPS[g]) throw new Error(`unknown group: ${g}`);
    await GROUPS[g]();
  }
} finally {
  saveList();
  await browser.close();
}
