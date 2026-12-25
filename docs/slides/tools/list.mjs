// The picture list ../anh-man-hinh/danh-sach.md: one row per image, kept when other groups run.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OUT = join(dirname(fileURLToPath(import.meta.url)), '../anh-man-hinh');
const LIST = join(OUT, 'danh-sach.md');

export const rows = new Map();
if (existsSync(LIST)) {
  for (const line of readFileSync(LIST, 'utf8').split('\n')) {
    const m = line.match(/^\| \[(.+?)\]\(.+?\) \| (.+) \| (.+) \|$/);
    if (m) rows.set(m[1], [m[2], m[3]]);
  }
}

export function saveList() {
  const body = [...rows].sort(([a], [b]) => a.localeCompare(b)).map(([f, [caption, src]]) => `| [${f}](${f}) | ${caption} | ${src} |`);
  writeFileSync(LIST, `# Ảnh màn hình của ứng dụng

Chụp tự động từ ứng dụng thật, không ghép và không sửa nội dung. Nhóm 01–13 chụp từ bản web ở cỡ điện thoại,
14 từ máy ảo Android, 15 từ máy ảo iPhone, 16 từ bản web trên máy tính, 17 từ trang quản trị.
Giờ tàu là dữ liệu thật. Tàu chậm, tàu dừng, sự cố và vị trí trực tiếp là mô phỏng theo \`docs/demo/live-incident.md\`,
kể cả khi nhãn "Giờ demo" không nằm trong khung ảnh.
Ảnh mất mạng chụp trên bản web khi chặn dữ liệu tàu; phần kiểm tra đăng nhập vẫn có mạng, vì bản web cần máy chủ cho việc đó.
"Minh" và mọi tài khoản trong ảnh trang quản trị là tài khoản giả.

| Ảnh | Nội dung | Nguồn |
|---|---|---|
${body.join('\n')}
`);
}
