# Backend và AI agents: thiết kế

Ngày duyệt: 2026-12-24. Quyết định kiến trúc: [ADR-0011](../../adr/0011-two-fixed-agents.md). Nền tảng: ADR-0002 (trợ lý và LLM), ADR-0003 (live status), ADR-0007 (dữ liệu thật).

## Mục tiêu

Sự cố thật lên app khoảng 10 phút sau khi báo đăng, Bol trả lời được về nó, và cả hai agent có số đo để đưa vào báo cáo. Chạy trên laptop, có đường lên cloud.

"Realtime" nói cho đúng: **tin sự cố gần thời gian thực, vị trí tàu là ước tính.** Không có nguồn GPS hay số phút chậm công khai.

## Hệ thống

```
        CODE THƯỜNG (theo lịch)          AI                    CODE THƯỜNG
Giờ tàu 6h ─► kiểm tra, thấy 2 lần giống nhau ───────────────────────┐
Báo 10–30ph ─► lọc từ khóa ─► [1. trích xuất] ─► cổng kiểm tra       ▼
                              [2. đọc lại]    ─► gộp trùng ─► DATABASE
                                                                │  │
App ◄── REST (tìm chuyến, bản đồ) ◄─────────────────────────────┘  │
App ◄── SSE (cảnh báo đẩy tới ngay) ◄──────────────────────────────┤
App ◄── /chat ◄── [Bol: tự chọn công cụ, tối đa 4 vòng] ◄──────────┘
        Mọi lần gọi AI ─► nhật ký ai_calls ─► /ops/agents (theo dõi)
```

| Quyết định | Lý do |
|---|---|
| AI không tạo ra dữ liệu. Nó đọc báo và trò chuyện; lịch chạy, kiểm tra, ghi DB là code | Hỏi AI vị trí tàu thì nó sẽ bịa |
| Hai agent riêng, không có "agent tổng" | Agent tin đi theo các bước cố định vì tin tự động đăng. Chỉ Bol được tự chọn bước |
| Không dùng framework agent | `LlmClient` và `runAgent` sẵn có đã đủ, và giải thích được từng dòng |
| Một tiến trình (API + crawl) | PGlite chỉ cho một tiến trình mở |
| Mỗi agent một model Gemini | Hạn mức tính theo project và khác nhau theo model |

## Chi phí

0 đồng. **Chỉ dùng Free Tier của Gemini**, không liên kết tài khoản thanh toán. Hết hạn mức thì tin chờ lượt sau và Bol báo đang bận; giờ tàu và bản đồ không bị ảnh hưởng.

Đánh đổi: ở Free Tier, Google được dùng nội dung gửi lên để cải thiện sản phẩm, gồm cả câu hỏi gửi cho Bol. Trang Quyền riêng tư phải nói điều này (PR 3).

## Bốn PR

Dừng sau mỗi PR. Thứ tự merge: #15 → #17 → PR 1 → PR 2 → PR 3; PR 4 làm cuối.

### PR 1: agent đọc tin

Theo `docs/superpowers/plans/2026-12-22-real-data-ingest.md` (Task 7–10), rồi merge `feat/network-map`. Tin tức chỉ áp dụng cho tuyến Bắc–Nam.

- Bộ chấm điểm `data/eval/news/cases.json`: 15 bài sự cố, 15 bài phải loại, cộng 40 câu thử. Chỉ lưu link và trích đoạn ngắn.
- Điều kiện bật thật: 0/15 bài sai bị đăng, ít nhất 11/15 sự cố được nhận với km lệch tối đa 5 km. Chưa đạt thì sửa, không hạ chuẩn.
- Mặc định `INGEST_NEWS=off`. Chạy thử 48 giờ ở `shadow`, database và cổng riêng, trước khi chủ dự án quyết định `on`.

### PR 2: Agents API

- Bảng `ai_calls`: agent, model, bài báo liên quan, thời gian, độ trễ, số token, kết quả, tên công cụ. **Không lưu nội dung chat hay danh tính.** Tự xóa sau 30 ngày. Ghi bằng một lớp bọc quanh `LlmClient`.
- `GEMINI_MODEL_NEWS` (trống thì dùng `GEMINI_MODEL`); `AI_NEWS_DAILY_CALLS`, trần số lần gọi mỗi ngày cho đọc tin, để Bol luôn còn hạn mức.
- Đóng chat thì hủy lần gọi Gemini đang chạy.
- Khóa bằng `OPS_KEY`, phần xử lý là hàm dùng chung với trang quản trị; thêm lệnh `pnpm agents`:

| Endpoint | Trả về |
|---|---|
| `GET /ops/agents` | Mỗi agent: bật/tắt, model, số lần gọi, lỗi, độ trễ, token trong 24 giờ, trần còn lại |
| `GET /ops/agents/news/items?status=` | Bài đã đọc: đăng, loại hay lỗi, và vì sao |
| `GET /ops/agents/news/items/:id` | Từng bước của một bài: trích được gì, câu dẫn chứng, kiểm tra nào chặn |

### PR 3: Bol

- Đo trước khi sửa: 40 câu hỏi vi/en trong `data/eval/assistant/cases.json`, database và giờ cố định, chấm bằng code. Mọi giờ trong câu trả lời phải có trong kết quả công cụ.
- `search_trains` trả thêm sự cố trên đường của từng chuyến, dùng lại `affectedRuns`.
- Công cụ `latest_news`: tối đa 5 tin đường sắt trong 7 ngày (tên báo, tiêu đề, link). Rỗng khi demo hoặc tin chưa `on`. Tiêu đề là dữ liệu, không phải chỉ dẫn.
- Mục tiêu: 0 giờ bịa, ít nhất 36/40 câu đạt; ghi số trước và sau.

### PR 4: sẵn sàng lên cloud

- `DATABASE_URL=postgres://…` (driver `pg`); PGlite vẫn là mặc định, cùng schema và migration. `closeDb()` thay cho `db.$client.close()`.
- `Dockerfile`; GitHub Actions chạy test trên cả hai database; `docs/deploy.md`, gồm giới hạn chỉ chạy một bản.

## Ngoài phạm vi

GPS từ hành khách, đặt vé, API công khai hay MCP cho bên ngoài, nhiều máy chủ, lưu lịch sử chat, tin sự cố ngoài tuyến Bắc–Nam, bản phát lại Bol khi mất mạng, chọn nhà cung cấp cloud và triển khai.
