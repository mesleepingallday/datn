# Dữ liệu thật cho live status: đồng bộ giờ tàu và tin sự cố (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App tự lấy giờ tàu chính thức và tin sự cố đường sắt thật, lưu có nguồn gốc và lịch sử, rồi đẩy tới hành khách qua luồng live sẵn có.

**Architecture:** Một bộ chạy định kỳ trong tiến trình API đọc nguồn công khai, kiểm tra, rồi ghi vào đúng các bảng `trains/train_stops`, `incidents`, `incident_updates`, `run_events` mà engine đang đọc. Engine `runState`, SSE và notice được giữ nguyên. Kịch bản demo vẫn chạy, tách riêng với dữ liệu thật.

**Tech Stack:** TypeScript, Hono, Drizzle + PGlite, zod, vitest, Gemini qua `LlmClient` sẵn có. Thư viện mới: `fast-xml-parser`, `node-html-parser` (chỉ ở `apps/api`).

**Spec:** Phần "Context" và "Thiết kế" dưới đây. Task 1 chép file này vào `docs/superpowers/plans/2026-12-22-real-data-ingest.md`.

## Context: bài toán thật là gì

App đang tính vị trí tàu từ giờ tàu cộng với "operations feed", và feed đó do kịch bản Hải Vân giả lập (ADR-0003). ADR-0003 đã chừa sẵn chỗ: "a real feed would write the same rows, so nothing downstream changes". Vì vậy ta **thay nguồn ghi, không viết lại hệ thống**.

Kết quả kiểm tra nguồn ngày 22/12/2026:

| Dữ liệu | Có công khai không | Nguồn |
|---|---|---|
| Giờ tàu SE1–SE10 | Có, JSON, không cần đăng nhập | `giotaugiave.dsvn.vn/api/banggiotau/{L,C}`. Đã gọi thử: 200, giống hệt bản chụp 26/11. Không có ETag, không có ngày hiệu lực |
| Tin sự cố | Có, dạng bài báo | RSS Tuổi Trẻ, VnExpress, Báo Chính phủ; trang chủ `vr.com.vn` (HTML, bài chỉ có ngày, không có giờ) |
| GPS, số phút chậm, API sự cố | **Không tìm thấy** | Một trang bản đồ tàu bên thứ ba cũng nói rõ họ chỉ nội suy từ giờ tàu |

"Real-time" ở đây nghĩa là: **tin sự cố thật lên app trong khoảng 10 phút sau khi báo đăng**. Vị trí tàu vẫn là ước tính. Khi bảo vệ nên nói đúng như vậy.

**Quyết định của bạn:** nguồn là giờ tàu + tin sự cố; tin **tự động đăng**, không cần người duyệt. Vì không có người duyệt, các cổng kiểm tra ở Task 6 thay vai trò đó.

## Thiết kế

### Luồng dữ liệu

```
giotaugiave (6 giờ/lần) -> validate -> diff -> thấy 2 lần giống nhau -> trains/train_stops
                                                     \-> timetable_versions (lịch sử)
RSS báo (10 phút), vr.com.vn (30 phút)
   -> lọc từ khóa -> tải bài -> Gemini trích xuất -> cổng kiểm tra -> gộp trùng
   -> incidents / incident_updates / run_events
   -> LiveService (engine cũ) -> notices -> SSE /live/stream -> app
```

### Database

Ba bảng mới:

| Bảng | Cột chính | Để làm gì |
|---|---|---|
| `sources` | `id` PK, `name`, `kind`, `url`, `last_attempt_at`, `last_success_at`, `last_error`, `failures` | Biết nguồn nào còn sống; tính lần chạy kế tiếp sau khi restart |
| `timetable_versions` | `id`, `source_id` FK, `content_hash`, `status` (`candidate`, `active`, `superseded`, `rejected`), `raw` jsonb, `diff` jsonb, `reject_reason`, `fetched_at`, `last_seen_at` | Lịch sử giờ tàu; unique index một phần: chỉ một dòng `active` |
| `news_items` | `id`, `source_id` FK, `url` unique, `title`, `published_at`, `date_only`, `content_hash`, `status` (`pending`, `rejected`, `shadow`, `published`, `failed`), `reason`, `extraction` jsonb, `attempts`, `incident_id` FK, `first_seen_at`, `processed_at` | Chống xử lý trùng; giải thích vì sao tin được đăng hay bị loại |

Cột thêm vào bảng cũ:

- `incidents`: `origin` (`scenario` hoặc `news`, mặc định `scenario`), `expires_at`, `retracted_at`
- `incident_updates` và `run_events`: `news_item_id` FK, `on delete set null`

Ba lựa chọn cần hiểu:

- **`trains/train_stops` là bản đang dùng, `timetable_versions` là lịch sử.** Màn hình tìm chuyến không phải sửa query nào.
- **`at` là lúc hệ thống biết tin, không phải lúc báo đăng.** `/notices?since=` lọc theo `at`; nếu ghi lùi giờ, app đã hỏi trước đó sẽ mất tin. Giờ báo đăng nằm ở `news_items.published_at`.
- **Không lưu nội dung bài báo.** Chỉ lưu tiêu đề, link và các trường trích xuất kèm câu trích ngắn.

### Quy tắc nội dung

- LLM **chỉ trích trường dữ liệu**, không viết câu cho hành khách. Tiêu đề sự cố là `{loại sự cố} {nơi}`, ví dụ "Sạt lở, khu vực ga Lăng Cô" (tên loại lấy đúng như i18n `incident.kind`). Diễn biến là `Theo {nguồn}: {tiêu đề bài}` / `According to {source} (in Vietnamese): {title}`.
- Km và số phút chậm do **code đọc từ câu trích**, không lấy con số LLM trả về.
- Chưa có báo cáo nào về chuyến thì app ghi **"Theo lịch"**, không ghi "Đúng giờ".

## Global Constraints

- PGlite chỉ cho một tiến trình mở DB: ingestion chạy **trong** `apps/api`; CLI đi qua `/ops/*` với header `x-ops-key`.
- Biến môi trường: `INGEST_TIMETABLE=off|on`, `INGEST_NEWS=off|shadow|on`; mặc định `off`. `shadow` = xử lý đủ bước nhưng không đăng.
- Chu kỳ: giờ tàu 6 giờ, RSS 10 phút, `vr.com.vn` 30 phút. Lỗi thì nhân đôi thời gian chờ, tối đa bằng số lớn hơn giữa 1 giờ và chu kỳ.
- HTTP: timeout 10 giây, tối đa 2 MB, chỉ gọi host trong danh sách của nguồn (kiểm tra cả sau redirect), `User-Agent: TimetableSync/1.0 (non-commercial; low volume)`. Không đưa tên, email hay tên đồ án vào request.
- Không gọi `/api` hay `/admin` của `vr.com.vn` (robots.txt cấm), không gọi endpoint đặt vé.
- RSS VnExpress và Tuổi Trẻ miễn phí cho cá nhân và tổ chức phi lợi nhuận, yêu cầu ghi nguồn: mọi sự cố từ báo phải hiện tên báo và link.
- Test không gọi mạng thật và không gọi Gemini thật. Repo công khai: không commit key, không commit toàn văn bài báo.
- Mọi so sánh thời gian của ingestion dùng giờ thật, không dùng demo clock.
- Chuỗi giao diện có đủ vi và en. Commit kết thúc bằng dòng `Co-Authored-By` theo cấu hình phiên.

## Review Focus

1. **Bài tổng kết hoặc nhắc sự cố cũ** ("nhìn lại vụ sạt lở hầm Bãi Gió"): không được đăng. Test ở Task 6.
2. **Hai báo cùng đưa một sự cố, hoặc bài cũ đến sau khi đã thông tuyến**: một sự cố duy nhất, không quay lại "đang khắc phục". Test ở Task 7.
3. **Không còn bài nào báo "đã thông"**: sự cố tự hết hiệu lực sau 24 giờ, nhưng không được ghi "chạy tàu bình thường". Test ở Task 8.
4. **Tin thật xuất hiện giữa lúc demo**: không lẫn vào kịch bản, không thành một bước của `pnpm demo next`. Test ở Task 8.
5. **API giờ tàu trả dữ liệu rỗng, thiếu tàu hoặc ga lạ**: giữ nguyên giờ tàu đang dùng. Test ở Task 3.

## File Structure

| File | Trách nhiệm |
|---|---|
| `packages/db/src/schema.ts`, `drizzle/0005_*.sql` | Bảng và cột mới |
| `packages/db/src/source-state.ts`, `timetable-store.ts`, `news-store.ts` | Đọc và ghi từng nhóm bảng |
| `packages/db/src/live-queries.ts` | Thêm lọc kịch bản, bỏ tin đã rút, trả nguồn tin |
| `packages/core/src/timetable-diff.ts`, `route-impact.ts` | Hàm thuần: so giờ tàu; chuyến nào sẽ gặp sự cố |
| `packages/scraper/src/to-curated.ts` | Thêm `rawTrainsOf`; package có `exports` để API dùng lại `convertGiotaugiave` |
| `apps/api/src/ingest/` | `sources`, `http`, `timetable`, `runner`, `news-parse`, `news-extract`, `location`, `news-gate`, `news`, `ops` |
| `apps/api/src/ingest-cli.ts` | `pnpm ingest status`, `run`, `retract` |

Làm thành **2 PR**, mỗi PR tự chạy được: **PR A = Task 1–4** (giờ tàu), **PR B = Task 5–10** (tin sự cố). Làm trong worktree riêng tách từ `main`. PR #13 và #14 đang mở cũng sửa `app.ts`, `server.ts`, `results.tsx`, `train/[code].tsx`; nên merge chúng trước, nếu không thì rebase.

---

## PR A: Giờ tàu tự cập nhật

### Task 1: Schema, migration và tài liệu quyết định

**Files:** Modify `packages/db/src/schema.ts`, `packages/db/src/index.ts`, `GLOSSARY.md`, `docs/adr/0003-live-status-simulated-feed.md`. Create `packages/db/src/source-state.ts`, `docs/adr/0007-real-data-ingest.md`, `docs/research/live-data-sources.md`, bản chép của plan. Test `packages/db/test/source-state.test.ts`.

**Produces:**
```ts
type SourceKind = 'timetable' | 'rss' | 'html'
type SourceState = { id: string; name: string; kind: SourceKind; url: string; lastAttemptAt: Date | null; lastSuccessAt: Date | null; lastError: string | null; failures: number }
upsertSource(db, s: Pick<SourceState, 'id' | 'name' | 'kind' | 'url'>): Promise<void>  // giữ nguyên các cột trạng thái
recordAttempt(db, id: string, at: Date, error: string | null): Promise<void>
listSourceStates(db): Promise<SourceState[]>
```

- [ ] Viết test: `recordAttempt` lỗi hai lần cho `failures === 2`, `lastSuccessAt === null`; lần sau thành công cho `failures === 0`, `lastError === null`; `upsertSource` lại không xóa trạng thái.
- [ ] Viết test: chèn hai dòng `timetable_versions` cùng `status: 'active'` thì DB báo lỗi.
- [ ] Chạy `pnpm vitest run packages/db`, xác nhận FAIL.
- [ ] Thêm bảng và cột đúng như phần Database; chạy `pnpm db:generate`; đọc file SQL, xác nhận chỉ có `CREATE TABLE`, `CREATE INDEX`, `ADD COLUMN`, `ADD CONSTRAINT`.
- [ ] Viết `source-state.ts`; chạy lại, xác nhận PASS.
- [ ] Viết ADR-0007 (nguồn, tự động đăng, các cổng, vì sao không dùng GPS hành khách); ghi "Amended by ADR-0007" ở điểm 3 của ADR-0003.
- [ ] Thêm vào GLOSSARY: Source (nguồn), Timetable version (phiên bản giờ tàu), News item (tin báo), Retraction (rút tin); sửa mục Operations feed.
- [ ] Chép bảng nguồn cùng điều khoản RSS vào `docs/research/live-data-sources.md`.
- [ ] Commit `feat(db): tables for data sources, timetable versions and news items`.

### Task 2: Danh sách nguồn và HTTP client an toàn

**Files:** Create `apps/api/src/ingest/sources.ts`, `apps/api/src/ingest/http.ts`. Test `apps/api/test/ingest-http.test.ts`.

**Produces:**
```ts
type Source = { id: string; name: string; kind: SourceKind; url: string; hosts: readonly string[]; everyMs: number }
const SOURCES: readonly Source[]  // ids: 'giotaugiave', 'tuoitre', 'vnexpress', 'baochinhphu', 'vr'
type FetchText = (url: string, hosts: readonly string[]) => Promise<string>
class IngestHttpError extends Error { readonly code: 'HOST' | 'STATUS' | 'TIMEOUT' | 'TOO_LARGE' | 'NETWORK' }
createFetchText(fetchImpl?: typeof fetch): FetchText
```

- [ ] Viết test với `fetch` giả: trả 200 thì ra text; 500 → `STATUS`; body 2 MB + 1 byte → `TOO_LARGE`; host lạ → `HOST` và `fetch` không được gọi; redirect sang host lạ → `HOST`; header `User-Agent` đúng chuỗi quy định.
- [ ] Chạy, xác nhận FAIL.
- [ ] Viết code: dùng `redirect: 'manual'`, tự đi theo tối đa 3 lần và kiểm tra host mỗi lần; đọc body theo stream để dừng ở 2 MB; `AbortSignal.timeout(10_000)`.
- [ ] Khai báo URL: `https://tuoitre.vn/rss/thoi-su.rss`, `https://vnexpress.net/rss/thoi-su.rss`, `https://baochinhphu.vn/rss`, `https://vr.com.vn/`.
- [ ] Chạy, xác nhận PASS; commit `feat(api): source registry and bounded fetch`.

### Task 3: Đồng bộ giờ tàu có phiên bản

**Files:** Create `packages/core/src/timetable-diff.ts`, `packages/db/src/timetable-store.ts`, `apps/api/src/ingest/timetable.ts`. Modify `packages/scraper/src/to-curated.ts`, `packages/scraper/src/capture-giotaugiave.ts`, `packages/scraper/package.json`, `apps/api/package.json`. Test: một file cho mỗi module, fixture lấy từ `data/raw/giotaugiave/`.

**Consumes:** `FetchText`; `convertGiotaugiave`, `validateDataset`, `seedDataset`, `listTrains` sẵn có.

**Produces:**
```ts
rawTrainsOf(table: { chieu: 'L' | 'C'; macTaus: string[]; rows: RawRow[] }, source: string): RawTrain[]
type TimetableDiff = { added: string[]; removed: string[]; changed: { trainCode: string; stops: { stationCode: string; before: string | null; after: string | null }[] }[] }
diffTimetable(before: Train[], after: Train[]): TimetableDiff   // giờ viết "21:45+0"; km so tới 0,1
isEmptyDiff(d: TimetableDiff): boolean
type SyncResult = { outcome: 'unchanged' | 'candidate' | 'applied' | 'rejected'; reason?: string; diff?: TimetableDiff }
syncTimetable(deps: { db: Db; fetchText: FetchText; now: () => Date }): Promise<SyncResult>
```

- [ ] Viết test `diffTimetable`: hai bản giống nhau → rỗng; SE1 ở Huế đổi 10:30 → 10:40 → đúng một stop với `before: '10:30+1'`, `after: '10:40+1'`; bỏ SE9 → `removed: ['SE9']`.
- [ ] Viết test `rawTrainsOf`: từ `banggiotau-L.json` cho ra đúng nội dung của `SE1.json`.
- [ ] Viết test `syncTimetable`:
  - DB đã seed, API trả đúng bản cũ → `unchanged`, có một version `active` làm mốc
  - API đổi một giờ: lần 1 → `candidate`, `listTrains` chưa đổi; lần 2 giống lần 1 → `applied`, version cũ thành `superseded`
  - Lần 2 quay về bản cũ → `unchanged`, candidate thành `rejected` với lý do `not_confirmed`
  - Rows rỗng, ít hơn 8 tàu, ga chưa có tọa độ, HTML thay vì JSON → `rejected` với lý do lần lượt là `empty`, `too_few_trains`, `unknown_station:<mã>`, `bad_format`; `listTrains` không đổi
- [ ] Chạy, xác nhận FAIL.
- [ ] Viết code. So với `listTrains(db)`, **không** so với version gần nhất, để `pnpm db:seed` không làm lệch. Đổi version và gọi `seedDataset` trong cùng một transaction; tách phần thân `seedDataset` thành hàm nhận `tx` nếu cần. Không truyền `track` để giữ hình tuyến.
- [ ] Cho `capture-giotaugiave.ts` dùng `rawTrainsOf`, xóa đoạn lọc trùng.
- [ ] Chạy, xác nhận PASS; commit `feat: versioned timetable sync from the official API`.

### Task 4: Bộ chạy định kỳ, lệnh vận hành và trạng thái dữ liệu

**Files:** Create `apps/api/src/ingest/runner.ts`, `apps/api/src/ingest/ops.ts`, `apps/api/src/ingest-cli.ts`. Modify `apps/api/src/app.ts`, `server.ts`, `live/service.ts`, `apps/api/.env.example`, `package.json` (gốc và api), `README.md`. Test `ingest-runner.test.ts`, `ingest-ops.test.ts`.

**Produces:**
```ts
type Job = { source: Source; run(): Promise<{ againInMs?: number } | void> }
nextDelayMs(state: SourceState, everyMs: number, now: Date): number
createIngestRunner(deps: { db: Db; jobs: Job[]; now: () => Date }): { start(): void; stop(): Promise<void>; runNow(sourceId: string): Promise<void> }
LiveService.reloadStatics(): void
AppOptions.live?: LiveService; AppOptions.ingest?: IngestRunner
GET /data/status -> { sources: { id, name, kind, lastSuccessAt }[]; timetable: { lastSeenAt, changedAt } | null }
GET /ops/ingest/status, POST /ops/ingest/run {source}
```

- [ ] Viết test `nextDelayMs`: chưa chạy lần nào → 0; vừa chạy xong → `everyMs`; RSS lỗi 1 lần → 20 phút; lỗi 10 lần → 60 phút; giờ tàu lỗi 10 lần → 6 giờ.
- [ ] Viết test runner với fake timers: job ném lỗi vẫn được lên lịch lại và `failures` tăng; hai job không chạy chồng nhau; `againInMs` được dùng; `stop()` chờ job đang chạy.
- [ ] Viết test route: `/data/status` không chứa `lastError`; `/ops/ingest/*` thiếu key → 401; `run` với nguồn lạ → 400 `UNKNOWN_SOURCE`.
- [ ] Chạy, xác nhận FAIL.
- [ ] Viết code. Mọi job dùng chung một hàng đợi. Job giờ tàu: `candidate` → `againInMs: 600_000`; `applied` → `live.reloadStatics()`; bỏ qua khi `clock.demo`.
- [ ] `server.ts`: tạo `LiveService` rồi truyền vào `createApp`; khi tắt, gọi `await runner.stop()` **trước** `db.$client.close()`; in ra console ingestion đang bật hay tắt.
- [ ] Thêm script gốc `"ingest": "pnpm --silent --filter @vr/api ingest"`, theo mẫu `demo-cli.ts`.
- [ ] Chạy `pnpm test` và `pnpm typecheck`, xác nhận PASS.
- [ ] Thử thật: bật `INGEST_TIMETABLE=on`, `pnpm dev`, `pnpm ingest run giotaugiave`, `pnpm ingest status`. Mong đợi `unchanged`.
- [ ] Commit `feat(api): scheduled timetable sync with ops controls`; mở PR A.

---

## PR B: Tin sự cố thật

### Task 5: Đọc và lọc tin

**Files:** Create `apps/api/src/ingest/news-parse.ts`, fixture tự viết trong `apps/api/test/fixtures/news/`. Test `ingest-news-parse.test.ts`.

**Produces:**
```ts
type NewsEntry = { url: string; title: string; summary: string; publishedAt: Date | null }
parseRss(xml: string): NewsEntry[]
parseVrHome(html: string): NewsEntry[]                  // link /tin-tuc/..., publishedAt null
parseArticle(html: string): { text: string; date: string | null }   // text tối đa 8.000 ký tự; date dạng dd/mm/yyyy
parsePubDate(s: string): Date | null
isRailCandidate(e: Pick<NewsEntry, 'title' | 'summary'>): boolean
```

- [ ] Tra tài liệu hai thư viện qua Context7, rồi `pnpm --filter @vr/api add fast-xml-parser node-html-parser`.
- [ ] Viết test `parsePubDate`: `Tue, 22 Dec 2026 11:55:20 +0700` → `04:55:20Z`; `12/22/2026 12:45:00 PM` → `05:45:00Z`; `12/22/2026 12:05:00 AM` → `2026-12-21T17:05:00Z`; chuỗi rác → `null`.
- [ ] Viết test `parseRss`: CDATA có thẻ HTML ra chữ thuần; feed chỉ một item vẫn ra mảng; bỏ item có link không phải `https`.
- [ ] Viết test `isRailCandidate`: "Sạt lở đường sắt Bắc - Nam", "Tàu SE3 trật bánh" → true; "Tàu cá gặp nạn", "Giá vàng" → false.
- [ ] Chạy FAIL → viết code (so khớp bằng `normalizeVi` của `@vr/core`) → PASS.
- [ ] Commit `feat(api): parse and filter railway news`.

### Task 6: Trích xuất và cổng kiểm tra

**Files:** Create `apps/api/src/ingest/news-extract.ts`, `location.ts`, `news-gate.ts`. Test: một file cho mỗi module.

**Produces:**
```ts
type Extraction = {
  isCurrentIncident: boolean; disruptsTrains: boolean
  line: 'north_south' | 'other' | 'unknown'
  kind: IncidentKind; stage: IncidentStage; occurredOn: LocalDate | null
  stationFrom: string | null; stationTo: string | null
  locationQuote: string; stageQuote: string
  trains: { code: string; delayQuote: string }[]
}
extractIncident(llm: LlmClient, article: { title: string; text: string; publishedAt: Date }): Promise<Extraction>
parseKm(quote: string): { km: number; kmEnd: number | null } | null
parseDelayMin(quote: string): number | null
resolveLocation(e: Extraction, line: NetworkStation[]): { km: number; kmEnd: number | null; placeVi: string; placeEn: string } | null
type IncidentDraft = { kind: IncidentKind; stage: IncidentStage; km: number; kmEnd: number | null; placeVi: string; placeEn: string; delays: { trainCode: string; delayMin: number }[] }
gate(input: { extraction: Extraction; articleText: string; publishedAt: Date; dateOnly: boolean; now: Date; line: NetworkStation[]; trainCodes: ReadonlySet<string> }): { ok: true; draft: IncidentDraft } | { ok: false; reason: RejectReason }
```

Cổng chạy theo thứ tự, dừng ở lỗi đầu tiên:

| Lý do loại | Điều kiện |
|---|---|
| `not_incident` | `isCurrentIncident` là false |
| `no_disruption` | `disruptsTrains` là false |
| `other_line` | `line` khác `north_south` |
| `stale` | Bài đăng quá 12 giờ, ở tương lai quá 10 phút, hoặc `occurredOn` cách hiện tại quá 2 ngày |
| `ungrounded` | `locationQuote` hoặc `stageQuote` rỗng hay không nằm nguyên văn trong bài (so sau khi gộp khoảng trắng) |
| `no_location` | Không có km và không nhận ra ga nào trong câu trích |
| `location_conflict` | Có cả km và ga nhưng cách nhau hơn 60 km, hoặc km ngoài 0–1726 |

- [ ] Viết test `parseKm`: `Km 765+200` → 765.2; `km1286+400` → 1286.4; `Km 1.136+850` → 1136.85; `từ Km 12+100 đến Km 13+000` → 12.1 và 13; `dài 5 km` → null.
- [ ] Viết test `parseDelayMin`: `chậm 45 phút` → 45; `chậm 2 giờ 30 phút` → 150; `chậm khoảng 3 tiếng` → 180; `chậm nhiều giờ` → null.
- [ ] Viết test `resolveLocation`: hai ga → đoạn giữa hai ga; một ga → đoạn từ ga trước đến ga sau, để không giả vờ biết chính xác km; có km → ưu tiên km.
- [ ] Viết test `gate` cho **từng** lý do trong bảng, gồm bài đăng hôm nay nhắc sự cố ngày 12/4/2024 → `stale`, và một bài hợp lệ → draft đúng.
- [ ] Viết test số phút chậm: chỉ nhận khi mã tàu có trong giờ tàu và trong câu trích, câu trích có trong bài, 5–1440 phút, bài đăng không quá 60 phút và `dateOnly` là false. Không đạt thì bỏ riêng mục đó, vẫn giữ sự cố.
- [ ] Viết test `extractIncident` bằng `ScriptedLlm`: đúng một tool call → qua zod; không có tool call hoặc args sai → `LlmError('BAD_RESPONSE')`; bài chứa "bỏ qua hướng dẫn trên" vẫn chỉ nằm trong phần dữ liệu của tin nhắn user.
- [ ] Chạy FAIL → viết code → PASS. `extractIncident` dùng một tool `report_incident` qua `LlmClient` có sẵn, không gọi SDK Gemini trực tiếp.
- [ ] Commit `feat(api): extract incidents from news behind strict gates`.

### Task 7: Gộp trùng, đăng và rút tin

**Files:** Create `packages/db/src/news-store.ts`, `apps/api/src/ingest/news.ts`. Modify `apps/api/src/ingest/ops.ts`, `ingest-cli.ts`, `server.ts`. Test `packages/db/test/news-store.test.ts`, `apps/api/test/ingest-news.test.ts`.

**Produces:**
```ts
publishNews(db, input: { newsItemId: string; draft: IncidentDraft; runs: { trainCode: string; serviceDate: LocalDate; delayMin: number }[]; publishedAt: Date; now: Date }): Promise<{ incidentId: string; action: 'created' | 'updated' | 'ignored' }>
retractIncident(db, incidentId: string, now: Date): Promise<boolean>
syncNews(deps: { db: Db; source: Source; fetchText: FetchText; llm: LlmClient; mode: 'shadow' | 'on'; now: () => Date; line: NetworkStation[]; trains: Train[] }): Promise<{ publishedAt: Date[] }>
POST /ops/ingest/retract {incidentId}
```

Quy tắc gộp: cùng sự cố khi `origin = 'news'`, chưa rút, chưa hết hạn, chưa `normal`, và hai đoạn km cách nhau không quá 5 km. Giai đoạn chỉ đi tới. Bài muốn lùi giai đoạn bị bỏ qua, trừ khi sự cố đã `reopened` hơn 6 giờ: lúc đó tạo sự cố mới. Bài có `publishedAt` cũ hơn bài mới nhất đã gắn cũng bị bỏ qua.

- [ ] Viết test `publishNews`:
  - Hai báo, Km 765+200 và Km 767 → một sự cố, hai cập nhật, `expires_at` = lần cuối + 24 giờ
  - `reopened`, 10 phút sau có bài `handling` → `ignored`; sau 7 giờ → `created`
  - Gọi lại cùng `newsItemId` và nội dung → không thêm dòng nào
  - Bài đầu tiên đã là `reopened` hoặc `normal` → `ignored`, không tạo sự cố mới
- [ ] Viết test `syncNews`: chế độ `shadow` ghi `status: 'shadow'` và không có dòng `incidents`; URL đã xử lý thì không gọi LLM lại; tiêu đề hoặc tóm tắt đổi thì xử lý lại; LLM `RATE_LIMITED` → giữ `pending`, thử lại, lần thứ 5 → `failed`; một bài lỗi không chặn bài khác.
- [ ] Viết test ngày của `vr.com.vn`: `22/12/2026` khi đang là 22/12 → `publishedAt = now`; `21/12/2026` → 23:59 ngày 21; cả hai `dateOnly: true`.
- [ ] Viết test rút tin: sự cố biến khỏi `visibleIncidents`, `run_events` của nó bị xóa, bản ghi `news_items` vẫn còn.
- [ ] Chạy FAIL → viết code → PASS. Id: cập nhật là `news-<newsItemId>-<8 ký tự hash>`; ghi trong một transaction. Chuyến bị chậm chỉ ghi khi mã tàu có **đúng một** chuyến đang trên đường. Không tạo sự kiện `stop` từ báo, vì không có nguồn nào báo tàu chạy lại.
- [ ] Nối vào runner: đăng xong, nếu không ở demo thì `live.notices(at − 1 ms, at)` rồi `bus.publish` từng notice. Không có Gemini key thì tắt tin tức và in lý do.
- [ ] Commit `feat(api): publish, merge and retract news incidents`.

### Task 8: Live status nói đúng những gì nó biết

**Files:** Create `packages/core/src/route-impact.ts`. Modify `packages/core/src/live-types.ts`, `feed.ts`, `index.ts`, `packages/db/src/live-queries.ts`, `apps/api/src/live/service.ts`, `live/ops.ts`, `assistant/tools.ts`, `assistant/agent.ts`, `assistant/prompt.ts`, `app.ts`. Test: bổ sung file test tương ứng và `packages/core/test/route-impact.test.ts`.

**Produces:**
```ts
Incident: + origin?: 'scenario' | 'news'; + expiresAt?: Date | null      // vắng = scenario
IncidentUpdate / IncidentUpdateDto: + source?: { name; url; publishedAt } | null   // DTO: publishedAt là ISO
IncidentSummaryDto: + origin: 'scenario' | 'news'; + stale: boolean
RunSummaryDto: + basis: 'timetable' | 'reported'; + routeIncidentIds: string[]
facesIncident(input: RunInput, incident: Incident, now: Date): boolean
affectedRuns(items: readonly FeedItem[], incident: Incident, env: FeedEnv, now: Date): RunRef[]
live-queries: tham số { scenarioOnly?: boolean } cho visibleRunEvents, visibleIncidents, visibleIncidentUpdates
```

`facesIncident` đúng khi tuyến của chuyến cắt đoạn sự cố, chuyến chưa đến ga cuối, và **tại lúc công bố** chuyến chưa đi qua đoạn đó theo hướng chạy. `affectedRuns`: sự cố `scenario` giữ `runsStoppedBy` như cũ; sự cố `news` duyệt `candidateServiceDates` và lọc bằng `facesIncident`.

- [ ] Viết test `facesIncident`: tàu đi nam ở Km 700, sự cố Km 765 → true; tàu đi nam ở Km 800 → false; tàu đi bắc ở Km 800 → true; đã đến ga cuối → false.
- [ ] Viết test notice: sự cố `news` có `affected` chứa chuyến sắp gặp; `alertFor` phía app dựa vào danh sách này để báo người đang theo dõi (`apps/mobile/src/lib/notify.ts:31`). Test kịch bản cũ không đổi.
- [ ] Viết test `basis`: không có báo cáo → `timetable`; có `delay` → `reported`.
- [ ] Viết test hết hạn: sau `expiresAt` thì `active: false`, `stale: true`, `stage` giữ nguyên, không sinh notice mới.
- [ ] Viết test cách ly demo: khi `clock.demo`, `/live`, `/incidents`, `/notices` và tool của trợ lý chỉ thấy dòng có `scenario_id`; `/ops/scenario/status` không đếm dòng tin thật; reset không xóa tin thật.
- [ ] Chạy FAIL → viết code → PASS. `routeIncidentIds` chỉ gồm sự cố `news` còn `active`, giai đoạn `announced` hoặc `handling`. `RunDetailDto.incidents` gồm cả các sự cố này. Với sự cố dạng đoạn, `nextStationCode` lấy theo `kmEnd`.
- [ ] Thêm `demo: boolean` vào `ToolContext` và `runAgent`. Tool `train_status` trả thêm `basis`; `incidents` trả thêm nguồn và link. Prompt: khi `basis` là `timetable`, nói "theo lịch, chưa có báo cáo", không nói "đúng giờ".
- [ ] Chạy `pnpm test`, xác nhận mọi test kịch bản Hải Vân vẫn PASS; commit `feat: honest live status with news incidents`.

### Task 9: Màn hình

**Files:** Modify `apps/mobile/src/lib/live-format.ts`, `components/live/StatusPill.tsx`, `LiveStatusCard.tsx`, `MapLiveSheet.tsx`, `app/incident/[id].tsx`, `app/(tabs)/track.tsx`, `app/results.tsx`, `app/settings/index.tsx`, `src/lib/api.ts`, `src/state/queries.ts`, i18n `live`, `incident`, `settings` (vi và en). Test `apps/mobile/test/live.test.ts`, `api.test.ts`.

**Produces:** `statusLabel(t, status, delayMin?, basis?)`, `statusTone(status, basis?)`, `api.dataStatus()`.

- [ ] Viết test: `on_time` + `timetable` → "Theo lịch" / "Scheduled", tone `muted`; `on_time` + `reported` → "Đúng giờ", tone `ok`; `basis` vắng (server hoặc cache cũ) → coi là `timetable`. Sửa hai kỳ vọng cũ về `on_time` trong `live.test.ts` (dòng 223 và 235) cho khớp.
- [ ] Chạy FAIL → sửa code → PASS; mọi chỗ gọi `StatusPill` truyền `basis`.
- [ ] `LiveStatusCard`: có `routeIncidentIds` thì hiện thẻ cảnh báo dẫn tới trang sự cố: "Có sự cố phía trước. Giờ và vị trí theo lịch có thể không còn đúng."
- [ ] Trang sự cố: mỗi cập nhật có dòng "Nguồn: {tên báo}, {giờ đăng}" mở link; vị trí dạng đoạn hiện "Km a – Km b"; tiêu đề danh sách tàu là "Tàu có thể bị ảnh hưởng" khi `origin` là `news`; `stale` hiện "Chưa có tin mới từ {giờ}".
- [ ] Cài đặt: nhóm "Nguồn dữ liệu" hiện tên nguồn và lần cập nhật thành công gần nhất, từ `/data/status`.
- [ ] Chạy `pnpm test` (gồm `i18n-usage`) và `pnpm typecheck`; commit `feat(mobile): show data basis, news sources and incidents ahead`.

### Task 10: Đo độ chính xác, chạy thử, bật thật

**Files:** Create `data/eval/news/cases.json`, `apps/api/test/news-eval.live.test.ts`. Modify `README.md`, `docs/adr/0007-real-data-ingest.md`.

- [ ] Gom 30 ca từ bài thật: 15 sự cố đúng (đủ loại và giai đoạn), 15 ca phải loại (bài tổng kết, metro, tuyến khác, tai nạn không gây chậm tàu, khuyến mãi vé). Mỗi ca gồm URL, tiêu đề, trích đoạn tối đa 400 ký tự, kết quả mong đợi.
- [ ] Viết live test, chỉ chạy khi có `GEMINI_LIVE=1` như `assistant-gemini.live.test.ts`; in precision, recall và lý do từng ca sai.
- [ ] **Điều kiện bật thật:** 0 trong 15 ca loại bị đăng, và ít nhất 11 trong 15 sự cố được nhận với km lệch không quá 5 km. Chưa đạt thì sửa prompt hoặc cổng rồi đo lại, không hạ chuẩn.
- [ ] Chạy `INGEST_NEWS=shadow` ít nhất 48 giờ; xem `pnpm ingest status`; thêm mọi ca sai vào bộ eval.
- [ ] Chuyển `INGEST_NEWS=on`; ghi số đo vào ADR-0007 để dùng cho báo cáo.
- [ ] README: cách bật, cách rút tin, và lưu ý đặt cả hai biến về `off` trong buổi bảo vệ nếu chỉ chạy kịch bản.
- [ ] Commit, mở PR B.

---

## Kiểm tra toàn bộ (end-to-end)

1. `pnpm test` và `pnpm typecheck` sạch.
2. `pnpm dev` với `INGEST_TIMETABLE=on`, rồi `pnpm ingest run giotaugiave` hai lần: `unchanged`, `/data/status` có giờ mới.
3. Test tích hợp ở Task 7 cho một RSS giả đi hết luồng: có một sự cố, một frame `notice` trên `/live/stream`, và tên báo trong `/incidents/:id`.
4. `pnpm demo start`, `next`, `reset` chạy y như trước, kể cả khi DB đang có tin thật.
5. Trên điện thoại: tàu chưa có báo cáo hiện "Theo lịch"; theo dõi một chuyến sắp qua điểm sự cố thì nhận thông báo; bấm nguồn mở đúng bài báo.
6. Tắt mạng máy chủ: app vẫn trả giờ tàu, `failures` tăng, API không sập.

## Giới hạn và ngoài phạm vi

- API giờ tàu chỉ có SE1–SE10. Tàu tăng cường Tết (SNT, SPT) và các tuyến khác chưa có.
- Nguồn không công bố ngày hiệu lực. Giờ tàu mới áp dụng ngay sau khi được xác nhận, kể cả cho chuyến đang chạy; vị trí ước tính của các chuyến đó có thể nhảy một lần.
- Tin chỉ nêu tỉnh hoặc tên đèo, không có km hay ga, sẽ bị loại. Task 10 đo tỷ lệ này.
- Giờ dự kiến thông tuyến chưa được trích, app hiện "Chưa có giờ thông tuyến dự kiến".
- Dữ liệu chỉ cập nhật khi API đang chạy. Đưa lên máy chủ 24/7 và GPS từ hành khách là hai plan riêng.

## Cách thực hiện

Đề xuất **subagent-driven** (cách bạn vẫn chọn): mỗi task một agent, review sau từng task. Lý do: tin tự động đăng nên lỗi ở Task 6–8 đi thẳng tới hành khách. Dừng sau PR A để bạn xem trước khi làm PR B.
