# Dựng lại bộ slide Design Thinking

| File | Việc |
|---|---|
| `capture.mjs` | Chụp ảnh từ bản web thật vào `../anh-man-hinh/`, ghi mỗi ảnh và nguồn vào `danh-sach.md` |
| `serve.mjs` | Phục vụ bản web đã xuất ở cổng 8108 |
| `coverage.py` | Tính lại độ phủ trong `docs/research/pain-points.md` và báo điểm đau bị sót |
| `build_deck.py` | Dựng `../diem-dau-nguoi-dung.pptx` từ `pain-points.md`, các ảnh và mẫu của `../bao-cao-tien-do.pptx` |
| `check_deck.py` | Kiểm tra số slide, ghi chú, cỡ chữ từ 12 pt, câu đã cũ |

## Chỉ sửa chữ hoặc số liệu

Đừng sửa thẳng file `.pptx`: lần dựng sau sẽ ghi đè. Sửa `pain-points.md` hoặc `build_deck.py`, rồi:

```bash
pip install python-pptx pillow
python docs/slides/tools/coverage.py docs/research/pain-points.md --write
python docs/slides/tools/build_deck.py
python docs/slides/tools/check_deck.py
```

Sau đó mở file bằng PowerPoint và xem từng slide.

## Chụp lại ảnh

Dùng database tạm, đừng dùng database thật: script tạo tài khoản giả "Minh" và chạy kịch bản sự cố.

```bash
# 1. Bản web (trong apps/mobile). Mã Google giả chỉ để nút đăng nhập Google hiện ra.
EXPO_PUBLIC_API_URL=http://localhost:3107 EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=demo.apps.googleusercontent.com \
  npx expo export --platform web --output-dir /duong/dan/web

# 2. Database tạm (ở gốc kho mã)
DATABASE_URL=pglite:/duong/dan/pg pnpm db:seed

# 3. API (trong apps/api). Các nhóm bol-* cần thêm GEMINI_API_KEY, GEMINI_MODEL.
DATABASE_URL=pglite:/duong/dan/pg PORT=3107 WEB_ORIGINS=http://localhost:8108 OPS_KEY=scratch-ops \
  BETTER_AUTH_SECRET=chuoi-bat-ky-dai-hon-32-ky-tu-de-thu NODE_ENV=development HIBP_CHECK=off INGEST_TIMETABLE=off \
  node --import tsx src/server.ts > /duong/dan/api.log

# 4. Máy chủ web
node docs/slides/tools/serve.mjs /duong/dan/web

# 5. Chụp: lần đầu chạy nhóm dang-ky để tạo tài khoản Minh
export API_LOG=/duong/dan/api.log SESSION=/duong/dan/session.json
node docs/slides/tools/capture.mjs "main@<commit>" dang-ky
node docs/slides/tools/capture.mjs "main@<commit>" tim-chuyen so-sanh
```

`session.json` chứa phiên đăng nhập: để ngoài kho mã, đừng commit. Tên các nhóm nằm trong `capture.mjs`. Khi các PR chưa gộp, bốn phần này phải chụp từ bản web của đúng nhánh:
`mat-mang` (PR #13), `gui-chuyen` (PR #14), `ban-do-1..3` (PR #17, #18), `nhac-ra-ga` và `thong-bao` (PR #19).
Khi một PR đã gộp: chụp lại nhóm đó từ `main`, đổi tình trạng trong `pain-points.md` mục 6 và `prs` trong `build_deck.py`.
