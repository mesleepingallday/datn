// Joins the clips that phone/flow.yaml recorded into ../video/<platform>.mp4 and files its stills.
//   node phone.mjs android|ios <folder of the downloaded artifact> <source, e.g. "main@6a06325">
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUT, rows, saveList } from './list.mjs';
import { joinClips } from './video.mjs';

const CHAPTERS = {
  '01': 'Mở ứng dụng lần đầu', '02': 'Đăng nhập', '03': 'Tìm tàu: gõ tên ga không dấu', '04': 'So sánh các chuyến',
  '05': 'Xem chi tiết, theo dõi chuyến SE1', '06': 'Có sự cố: nhận thông báo (mô phỏng)', '07': 'Xem tàu trên bản đồ', '08': 'Muốn mua vé: dẫn sang dsvn.vn',
};
const STILLS = {
  'trang-chu': 'Trang chủ: đã chọn Đà Nẵng → Sài Gòn', 'ket-qua': 'Danh sách chuyến để so sánh', 'chi-tiet-tau': 'Chi tiết tàu SE1, đang theo dõi',
  'thong-bao': 'Thông báo SE1 dừng vì cây đổ (mô phỏng)', 'thong-bao-he-thong': 'Thông báo của ứng dụng trong ngăn thông báo Android (mô phỏng)',
  'ban-do': 'Vị trí ước tính của tàu trên bản đồ', 'theo-doi': 'Tab Theo dõi',
};
const [, , platform, from, source] = process.argv;
const [folder, device] = { android: ['14-android', 'máy ảo Android 14'], ios: ['15-ios', 'máy ảo iPhone 17, iOS 26'] }[platform];
const files = readdirSync(from, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

const clips = Object.entries(CHAPTERS).map(([id, title]) => {
  const file = files.find((f) => basename(f) === `${id}.mp4`);
  if (!file) throw new Error(`chapter ${id} is missing`);
  return { file, title };
});
const HERE = dirname(fileURLToPath(import.meta.url));
joinClips({ clips, width: 540, out: join(HERE, `../video/${platform}.mp4`), dir: mkdtempSync(join(tmpdir(), 'vr-phone-')) });

mkdirSync(join(OUT, folder), { recursive: true });
for (const [name, caption] of Object.entries(STILLS)) {
  const file = files.find((f) => basename(f) === `${name}.png`);
  if (!file) { console.log('   no still', name); continue; }
  copyFileSync(file, join(OUT, folder, `${name}.png`));
  rows.set(`${folder}/${name}.png`, [`${caption} (${device})`, source]);
}
saveList();
