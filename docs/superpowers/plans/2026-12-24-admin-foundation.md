# Admin foundation (PR 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `http://localhost:3000/admin` lets a listed operator sign in, see what needs attention, manage accounts, and read the audit log.

**Architecture:** `apps/api/src/admin/` holds the access checks and JSON routes; `packages/db/src/admin-queries.ts` holds every query, with each action and its audit entry in one transaction; `apps/admin` is a Vite SPA that the API serves from `apps/admin/dist`. DTO types are shared through `@vr/core`.

**Tech Stack:** Hono 4, Better Auth 1.7.30 (`admin` plugin), Drizzle on PGlite, Zod 4, Vitest 5; Vite 8, React 19.3.0, Tailwind 4 (`@tailwindcss/vite`), React Router 8, TanStack Query 5, `radix-ui`, `lucide-react`, `@fontsource/be-vietnam-pro`.

**Spec:** `docs/superpowers/specs/2026-12-24-admin-design.md`

## Global Constraints

- Access checks in the spec's order: no `ADMIN_EMAILS` 404; not loopback 404; wrong `Host` 404; foreign `Origin` 403 `ADMIN_ORIGIN`; no session 401 `UNAUTHENTICATED`; not a listed, verified email 403 `ADMIN_ONLY`. The first four cover `/admin` and `/admin/*`, the last two `/admin/api/*`.
- Refusals with 404 have the same body as an unknown route: `{ error: { code: 'NOT_FOUND', message: 'Route not found' } }`.
- Admin code reads real time (`realNow`), never the demo clock, except where it reports the demo clock.
- Session tokens, password hashes, IP addresses and user agents never leave the API through `/admin/api/*`.
- Every action writes one audit entry in the same transaction; an action that fails writes none.
- Admin accounts (email in `ADMIN_EMAILS`) cannot be acted on: 403 `TARGET_IS_ADMIN`.
- `/ops/*` and both CLIs do not change; `ops.test.ts` and `ingest-ops.test.ts` pass unmodified.
- UI text is Vietnamese. No text under 14 px. Everything works by keyboard. Colours equal `apps/mobile/global.css`; light or dark by the system.
- Error body everywhere: `{ error: { code, message } }`, through `ApiError`.
- Read Context7 (or the installed package's source) before using Vite, Tailwind 4, React Router 8, TanStack Query, Radix or Better Auth.
- This laptop has 16 GB: `pnpm vitest run <files> --maxWorkers=2`; leave no server running.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Never commit email addresses or secrets: the repo is public.

## Review Focus

- Searching for `100%` or `_`: treated as text, not as a wildcard (Task 1).
- Vietnamese typed in decomposed form (NFD), or without accents: finds the same accounts (Task 1).
- A tunnel or proxy that connects from loopback and rewrites `Host`: refused (Task 2).
- An account with only a phone number: shows the number, never the `@phone.invalid` address, and is deleted by typing the number (Task 3).
- The session ends while a page is open: the sign-in form comes back, not an error (Task 5).

---

### Task 1: Ban columns, audit table and account queries

**Files:**
- Modify: `packages/db/src/schema.ts`, `packages/db/src/index.ts`
- Create: `packages/db/drizzle/0007_admin.sql` (with its snapshot and journal entry, by `pnpm db:generate --name admin`), `packages/db/src/admin-queries.ts`
- Test: `packages/db/test/admin-queries.test.ts`

**Interfaces — Produces** (all exported from `@vr/db`):

```ts
// schema.ts. user: role text; banned boolean default false; banReason text; banExpires timestamptz (all nullable, names as Better Auth's admin plugin)
// session: impersonatedBy text nullable
export const adminAudit; // table admin_audit: id bigserial pk, at timestamptz not null, actorId text, actorEmail text, action text, targetType text null, targetId text null, targetLabel text null, detail jsonb not null default {}; index on (targetType, targetId)

// admin-queries.ts
export type AuditBy = { actorId: string; actorEmail: string; at: Date };
export type AuditTarget = { type: string; id: string; label: string };
export type AuditRow = typeof adminAudit.$inferSelect;
export type AccountRow = {
  id: string; name: string; email: string; emailVerified: boolean;
  phoneNumber: string | null; phoneNumberVerified: boolean;
  createdAt: Date; banned: boolean; banReason: string | null;
  providers: string[];          // distinct account.provider_id, sorted
  sessions: number;             // not expired at `now`
  lastActiveAt: Date | null;    // newest session.updated_at among those
};
export function recordAudit(tx: Tx, by: AuditBy, entry: { action: string; target?: AuditTarget; detail?: Record<string, string | number> }): Promise<void>;
export function listAccounts(db: Db, q: { search?: string; limit: number; offset: number; now: Date }): Promise<{ rows: AccountRow[]; total: number }>; // newest first, then id
export function getAccount(db: Db, id: string, now: Date): Promise<AccountRow | null>;
export function revokeAccountSessions(db: Db, id: string, by: AuditBy): Promise<number | null>; // deletes all, counts those still valid at by.at; null: no such account
export function banAccount(db: Db, id: string, reason: string, by: AuditBy): Promise<boolean>;   // false: none, or already banned
export function unbanAccount(db: Db, id: string, by: AuditBy): Promise<boolean>;                 // false: none, or not banned
export function deleteAccount(db: Db, id: string, by: AuditBy): Promise<boolean>;                // false: none
export function listAudit(db: Db, q: { before?: number; limit: number }): Promise<AuditRow[]>;   // newest first; before: id, exclusive
```

Actions are `account.revoke_sessions` (detail `{ sessions: n }`), `account.ban` (`{ reason }`), `account.unban`, `account.delete`. The target is `{ type: 'account', id, label }`; label is `maskEmail(email)`, or for an address ending in `@phone.invalid` the phone number with all but its last 3 digits masked, such as `•••678`.

`search` matches a part of the name, email or phone number, ignoring case and Vietnamese accents. The phone number also matches what `normalizeVnPhone` makes of the input. An address ending in `@phone.invalid` never matches as an email.

- [ ] **Step 1:** Failing tests: an old database (migrations 0000–0006 with a user in it, then 0007) keeps its user with `banned` false; list order, total and paging; `providers`, `sessions` without expired ones, `lastActiveAt`; search `nguyen` and NFD `Nguyễn` both find `Nguyễn Văn An`, `dung` finds `Đặng Dũng`, `0912345678` finds `+84912345678`, `%` and `_` find only names holding them, `phone.invalid` finds nothing; ban sets the reason, deletes that account's sessions and no other's, and writes one entry; banning again returns false and writes none; unban clears `banned`, `ban_reason` and `ban_expires`; revoke returns the count, and 0 sessions still writes an entry; delete removes `account` and `session` rows and leaves its audit entry with a masked label; every action on an unknown id returns null/false and writes nothing; when the audit insert fails (drop the table in the test) the ban is rolled back; `listAudit` pages by `before`.
- [ ] **Step 2:** Run `pnpm vitest run packages/db/test/admin-queries.test.ts --maxWorkers=2`; expect failure on the missing exports.
- [ ] **Step 3:** Implement. Accent folding in SQL: `translate(lower(normalize(x, NFC)), <accented letters>, <plain letters>)` against `normalizeVi` of the input; check what `normalizeVi` does to spaces first and make both sides agree. Escape `\`, `%` and `_`.
- [ ] **Step 4:** Tests pass, `pnpm vitest run packages/db --maxWorkers=2` passes, `pnpm exec tsc -b` is clean.
- [ ] **Step 5:** Commit `feat(db): bans, the audit log and the account queries of the admin page`.

---

### Task 2: Who may reach /admin, and the page itself

**Files:**
- Create: `packages/core/src/admin-types.ts`, `apps/api/src/admin/access.ts`, `apps/api/src/admin/routes.ts`, `apps/api/src/admin/page.ts`
- Modify: `packages/core/src/index.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/auth/auth.ts`, `apps/api/src/auth/env.ts`, `apps/api/src/auth/session.ts`, `apps/api/src/http.ts`, `apps/api/.env.example`
- Test: `apps/api/test/admin-access.test.ts`, `apps/api/test/admin-page.test.ts`, `apps/api/test/admin-ban.test.ts`

**Interfaces**
- Consumes: Task 1's `banAccount`, `unbanAccount`.
- Produces:

```ts
// core/admin-types.ts (types only, exported from @vr/core)
export type AdminMeDto = { name: string; email: string };

// auth/env.ts
export function parseAdminEmails(env: Env): string[];   // ADMIN_EMAILS: comma-separated, trimmed, lower case, blanks dropped
export function adminOrigins(env: Env): string[];       // [] without ADMIN_EMAILS; else http://localhost and http://127.0.0.1 on PORT (default 3000) and on 5174 (Vite)

// auth/session.ts: SessionUser gains emailVerified: boolean (the Auth interface too)
// http.ts: ErrorStatus gains 403

// admin/access.ts
export function isLoopback(ip: string | undefined): boolean; // 127.0.0.0/8, ::1, and ::ffff: mapped 127.x
export function adminGate(deps: { emails: string[]; clientIp: (c: Context) => string | undefined }): MiddlewareHandler; // checks 1-3
export function requireAdmin(deps: { emails: string[]; auth: Auth | null }): MiddlewareHandler; // check 4, on top of requireSession; sets c.var.user

// admin/page.ts
export const ADMIN_DIST: string; // absolute path of apps/admin/dist
export function registerAdminPage(app: Hono, distDir: string): void;

// admin/routes.ts
export type AdminDeps = { db: Db; auth: Auth | null; emails: string[]; realNow: () => Date; live: LiveService; clock: DemoClock | null; ingest: IngestRunner | undefined };
export function registerAdminRoutes(app: Hono, deps: AdminDeps): void; // GET /admin/api/me here; Task 3 adds the rest

// app.ts: AppOptions gains
admin?: { emails: string[]; distDir?: string; realNow?: () => Date } | undefined;
```

`app.ts` resolves the caller's address in one place, used by both `/api/auth/*` and `adminGate`. It registers gate, API, then page. An unknown `/admin/api/*` path answers the JSON 404, never the page.

Better Auth: add `admin()` and put its 15 routes in `disabledPaths`: `/admin/set-role`, `get-user`, `create-user`, `update-user`, `list-users`, `list-user-sessions`, `unban-user`, `ban-user`, `impersonate-user`, `stop-impersonating`, `revoke-user-session`, `revoke-user-sessions`, `remove-user`, `set-user-password`, `has-permission` (each with the `/admin/` prefix). Export the list as `DISABLED_ADMIN_PATHS`. Add `adminOrigins(env)` to `trustedOrigins`; without it sign-in from the page fails whenever `BETTER_AUTH_URL` is a LAN address.

The page: files under `distDir` at `/admin/…`; any other GET path without a file extension gets `index.html` with `Cache-Control: no-store`; `/admin/assets/*` gets `public, max-age=31536000, immutable`; a missing asset is 404. `secureHeaders` applies to `/admin/*` with a CSP of `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`. When `index.html` is absent: 503 and a short Vietnamese HTML page that says to run `pnpm admin:build`. The check is made per request, so a build needs no restart.

`server.ts` passes `admin: { emails: parseAdminEmails(env) }` and prints `Admin page: http://localhost:<port>/admin` or `Admin page: disabled (set ADMIN_EMAILS in apps/api/.env)`. `.env.example` documents `ADMIN_EMAILS` with a blank value and says the account needs a password.

- [ ] **Step 1:** Failing tests in `admin-access.test.ts`, each over both `/admin` and `/admin/api/me` where it applies: no `admin` option or empty list 404; addresses `192.168.1.5`, `undefined`, `::ffff:10.0.0.1` 404 and `127.0.0.1`, `::1`, `::ffff:127.0.0.1` pass; `X-Forwarded-For`, `Forwarded`, `Via` or `CF-Connecting-IP` present 404 at any hop count; `Host` `evil.example:3000` and `localhost.evil.example` 404, `LOCALHOST:3000` and `127.0.0.1:3000` pass; `Origin: http://localhost:8081` and `Origin: null` 403 `ADMIN_ORIGIN`; same `Origin` passes; no session 401; an ordinary account 403 `ADMIN_ONLY`; a listed address in another letter case passes and returns `{ name, email }`; `auth: null` 503. The 404 body equals that of `/nope`. `/admin/api/nope` is a JSON 404 for an operator.
- [ ] **Step 2:** Failing tests in `admin-ban.test.ts`: every path of `admin().endpoints` is in `DISABLED_ADMIN_PATHS` and the two lists have the same length; each answers 404 through the app at `/api/auth<path>`, also for a signed-in operator; after `banAccount` the old cookie gets no session, sign-in answers 403 `BANNED_USER`, and after `unbanAccount` it works again; a banned phone account cannot sign in by code; sign-in with `Origin: http://localhost:3000` works while `BETTER_AUTH_URL` is `http://192.168.1.5:3000`, and only with `ADMIN_EMAILS` set.
- [ ] **Step 3:** Failing tests in `admin-page.test.ts` with a temporary `distDir`: index at `/admin`, `/admin/`, `/admin/accounts`; cache headers; missing asset 404; CSP present; no `index.html` gives 503 naming `pnpm admin:build`, and creating the file afterwards serves it.
- [ ] **Step 4:** Implement; the three files pass, then `pnpm vitest run apps/api --maxWorkers=2` and `pnpm exec tsc -b`.
- [ ] **Step 5:** Commit `feat(api): /admin, for listed operators on this machine only`.

---

### Task 3: Overview, accounts and audit API

**Files:**
- Create: `apps/api/src/admin/overview.ts`, `apps/api/src/admin/accounts.ts`
- Modify: `packages/core/src/admin-types.ts`, `packages/core/src/index.ts`, `apps/api/src/admin/routes.ts`
- Test: `apps/api/test/admin-overview.test.ts`, `apps/api/test/admin-accounts.test.ts`

**Interfaces**
- Consumes: Task 1's queries, Task 2's `AdminDeps` and `requireAdmin`; `SOURCES`, `TIMETABLE_SOURCE`, `latestVersion`, `listSourceStates`, `listTrains`, `LiveService.snapshot`.
- Produces (types in `@vr/core`):

```ts
export type SignInMethod = 'password' | 'google' | 'phone';
export type AdminAccountDto = {
  id: string; name: string;
  email: string | null;            // null for a phone-only account
  emailVerified: boolean;
  phone: string | null;            // E.164
  methods: SignInMethod[];
  sessions: number; lastActiveAt: Iso | null; createdAt: Iso;
  ban: { reason: string | null } | null;
  isAdmin: boolean;
};
export type AdminAccountPageDto = { accounts: AdminAccountDto[]; total: number; page: number; pageSize: number };
export type AuditAction = 'account.revoke_sessions' | 'account.ban' | 'account.unban' | 'account.delete';
export type AuditEntryDto = { id: number; at: Iso; actorEmail: string; action: AuditAction; target: { type: string; id: string; label: string } | null; detail: Record<string, string | number> };
export type AuditPageDto = { entries: AuditEntryDto[]; nextBefore: number | null };
export type AttentionDto =
  | { kind: 'no_timetable' }
  | { kind: 'demo_clock'; demoNow: Iso; since: Iso }     // since: the clock's anchorReal
  | { kind: 'source_failing'; sourceId: string; name: string; failures: number; lastError: string | null; lastAttemptAt: Iso | null }
  | { kind: 'source_stale'; sourceId: string; name: string; lastSuccessAt: Iso }
  | { kind: 'timetable_rejected'; reason: string | null; lastSeenAt: Iso };
export type AdminOverviewDto = {
  attention: AttentionDto[];       // in the order above
  live: { onLine: number; delayed: number; stopped: number; incidents: number } | null; // null: could not be read
  sources: { id: string; name: string; enabled: boolean; lastSuccessAt: Iso | null }[]; // the timetable, and any other that is on
  recent: AuditEntryDto[];         // 5
  unreadable: OverviewPart[];      // parts that failed; "nothing to do" only when this is empty too
};
export type OverviewPart = 'trains' | 'live' | 'sources' | 'timetable' | 'audit';
```

| Route | Body / query | Answers |
|---|---|---|
| `GET /admin/api/overview` | | `AdminOverviewDto` |
| `GET /admin/api/accounts` | `q` (≤ 100), `page` (from 1) | `AdminAccountPageDto`, 20 a page |
| `GET /admin/api/accounts/:id` | | `AdminAccountDto`; 404 `ACCOUNT_NOT_FOUND` |
| `POST /admin/api/accounts/:id/revoke-sessions` | | `{ sessions: n }` |
| `POST /admin/api/accounts/:id/ban` | `{ reason }`, 1–200 characters trimmed | the account; 409 `ALREADY_BANNED` |
| `POST /admin/api/accounts/:id/unban` | | the account; 409 `NOT_BANNED` |
| `POST /admin/api/accounts/:id/delete` | `{ confirm }` | `{ ok: true }`; 400 `CONFIRM_MISMATCH` unless it is the email (any case), or for a phone-only account the number in any form `normalizeVnPhone` reads |
| `GET /admin/api/audit` | `before`, `limit` (≤ 100, default 50) | `AuditPageDto` |

Attention rules are those of the spec's table. `timetable_rejected` holds when the latest rejected version was last seen after the active one, or there is no active one, and after the candidate, if there is one. `no_timetable` only when the trains were read and there are none. `live` counts runs from `live.snapshot()`: `delayed` is status `delayed`, `stopped` is status `stopped`. If the snapshot throws, log it and answer `live: null`. Every part that fails is listed in `unreadable`. Each part of the overview that fails must leave the others intact.

- [ ] **Step 1:** Failing tests. Overview: empty database gives `no_timetable` and 200; seeded and quiet gives `attention: []`; demo clock on; 2 failures nothing, 3 failures `source_failing`; success 19 h ago stale (period 6 h) and 17 h ago not; stale is silent while the demo clock is on; a source that is off is never reported; rejected newer than active, and older than active; a throwing snapshot gives `live: null`; `recent` has at most 5. Accounts: each route's answer and its audit entry (actor's email, action, masked label, detail); 404s; both 409s; `CONFIRM_MISMATCH` leaves the account; a reason of blanks and of 201 characters 400; acting on an operator's account, own or other, 403 `TARGET_IS_ADMIN` for all four actions with no entry; a phone-only account has `email: null` and is deleted with `0912 345 678`; the JSON of list and detail holds no token, password hash, IP or user agent; every route 401 without a session and 403 for an ordinary account; audit paging to the end gives `nextBefore: null`.
- [ ] **Step 2:** Run them; expect 404s.
- [ ] **Step 3:** Implement; `overview.ts` exports a pure `attention(input)` that the tests of thresholds can call.
- [ ] **Step 4:** `pnpm vitest run apps/api/test/admin-overview.test.ts apps/api/test/admin-accounts.test.ts --maxWorkers=2`, then all of `apps/api`, then `pnpm exec tsc -b`.
- [ ] **Step 5:** Commit `feat(api): the admin overview, accounts and audit log`.

---

### Task 4: The passenger app explains a ban

**Files:**
- Modify: `apps/mobile/src/lib/auth-errors.ts`, `apps/mobile/src/lib/i18n/vi/auth.ts`, `apps/mobile/src/lib/i18n/en/auth.ts`
- Test: `apps/mobile/test/auth-errors.test.ts`

- [ ] **Step 1:** Failing test: code `BANNED_USER` maps to `auth.errors.banned` in the contexts `sign-in`, `verify-code` and `other`; both languages have the key.
- [ ] **Step 2:** Implement. vi: `Tài khoản này đã bị khóa nên không đăng nhập được.` en: `This account is locked, so you can't sign in.` Trace the web's Google redirect, which comes back with `?error=BANNED_USER`: if the auth screens show an error from that parameter, make it this text; if they ignore the parameter, say so in the report and change nothing.
- [ ] **Step 3:** `pnpm vitest run apps/mobile --maxWorkers=2` and `pnpm --filter @vr/mobile typecheck`.
- [ ] **Step 4:** Commit `feat(mobile): say that an account is locked`.

---

### Task 5: The admin web app: sign-in, shell and build

**Files:**
- Create in `apps/admin/`: `package.json` (`@vr/admin`), `index.html`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/lib/api.ts`, `src/lib/format.ts`, `src/lib/session.tsx`, `src/components/Shell.tsx`, `src/components/ui.tsx`, `src/pages/SignIn.tsx`, and one-heading placeholders for the three pages of Task 6
- Modify: root `package.json`, `pnpm-lock.yaml`
- Test: `apps/admin/test/{tokens,api,format,session}.test.ts(x)`

**Interfaces**
- Consumes: `AdminMeDto`; `POST /api/auth/sign-in/email { email, password }`, `POST /api/auth/sign-out`.
- Produces:

```ts
// lib/api.ts
export class ApiFailure extends Error { status: number; code: string }        // status 0, code 'NETWORK' without an answer
export function api<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown }): Promise<T>; // path from /admin/api, same-origin cookies
export function errorText(err: unknown): string; // Vietnamese, by code; never the raw message
// lib/format.ts, all in Asia/Ho_Chi_Minh
export function ago(iso: string, now?: Date): string;      // 'vừa xong', '14 phút trước', '3 giờ trước', '2 ngày trước'; then the date
export function dateTime(iso: string): string;             // '09:12 24/12/2026'
// components/ui.tsx
Button (variants primary, plain, danger; busy), TextField, Tag (tones neutral, go, warn, danger), Dialog (title, description, children, footer; Radix), PageHeader, EmptyState, ErrorState (with "Thử lại"), Loading
```

Vite: `base: '/admin/'`, dev port 5174 strict, proxy `/admin/api` and `/api` to `http://localhost:3000` without `changeOrigin`, so `Host` and `Origin` still match. Router basename `/admin`; routes `/`, `/accounts`, `/audit`. Root scripts: `admin` (`pnpm --filter @vr/admin dev`), `admin:build`; `typecheck` also runs `@vr/admin`. React and React DOM are exactly `19.3.0`, as in the mobile app.

`styles.css` declares the tokens of `apps/mobile/global.css` under the same names, dark ones under `@media (prefers-color-scheme: dark)`, and exposes them to Tailwind through `@theme`. `tokens.test.ts` parses both files and compares every name and value for light and dark. Fonts: weights 400, 500, 600 and 700 with the Vietnamese subset, bundled, no network.

States of the session: loading; signed out (sign-in form); signed in but `ADMIN_ONLY` (says the account has no admin right, with a sign-out button); no server; signed in. Any 401 from any query returns to the sign-in form and keeps the address, so the same page opens after signing in. The sign-in form explains `INVALID_EMAIL_OR_PASSWORD`, `EMAIL_NOT_VERIFIED`, `BANNED_USER` and 429, and that a Google-only account must set a password through "Quên mật khẩu" in the passenger app.

Look: a dispatcher's desk, not a template. Canvas background, a 232 px sidebar on `surface` with a hairline, text at 15–16 px, headings 24 px semibold, tabular numbers, one accent (`go`), `warn` and `danger` only for state. No gradients, no shadows apart from dialogs, no cards in a grid. The pink arch `apps/mobile/assets/brand` may be the logo if there is an SVG. Focus rings are visible; a "Bỏ qua điều hướng" link comes first; the current page has `aria-current`.

- [ ] **Step 1:** Scaffold, then failing tests: tokens; `api` for a JSON error body, a non-JSON body and a failed fetch; `ago` at each boundary and `dateTime` across a UTC day change; session states, among them a 401 in the middle that shows the form, and signing in again shows the page that was open.
- [ ] **Step 2:** Implement. **Step 3:** `pnpm vitest run apps/admin --maxWorkers=2`, `pnpm typecheck`, `pnpm admin:build` (no warnings).
- [ ] **Step 4:** Commit `feat(admin): the admin web app with its sign-in`.

---

### Task 6: Overview, accounts and audit screens

**Files:**
- Create: `apps/admin/src/pages/{Overview,Accounts,AccountActions,AuditLog}.tsx`, `apps/admin/src/lib/{queries,labels}.ts`
- Test: `apps/admin/test/{overview,accounts,audit}.test.tsx`

**Interfaces — Consumes:** Task 3's DTOs and routes, Task 5's `api`, `errorText`, `ago`, `dateTime` and `ui.tsx`.

- **Tổng quan** (`/`): "Cần xử lý (n)" first, one row per `AttentionDto`: icon, one sentence, the detail (`lastError`, `reason`) in a second line, and what to do. In PR 1 that is a command in a `<code>` (`pnpm demo reset`, `pnpm ingest status`, `pnpm db:seed` after stopping the API). One row more says which parts could not be read (`unreadable`). "Không có việc cần xử lý." only when both lists are empty. Then "Đang chạy" (runs on the line, delayed, stopped, incidents) as one line of figures, "Dữ liệu", and "Thao tác gần đây" with a link to the log. Refreshes every 30 s; a failed refresh keeps the old figures and says so.
- **Tài khoản** (`/accounts?q=&page=`): search box (300 ms debounce, state in the URL; a new search goes back to page 1), a real `<table>`: name with email or phone, methods, sessions, last active, created, state. A row's menu (Radix) has "Đăng xuất khỏi mọi thiết bị", "Khóa…" or "Mở khóa", "Xóa…". An admin's row has the tag "Quản trị" and no menu. Ban asks for the reason (max 200, counter). Delete explains that it cannot be undone and enables its button only when what is typed matches. While a request runs its button is busy and cannot be pressed twice; an error stays in the dialog; success closes it, returns focus to the row's button and announces the result in a live region.
- **Nhật ký** (`/audit`): a table of time, who, action, target, detail, with "Xem thêm" while `nextBefore` is set. `labels.ts` has the Vietnamese for every `AuditAction`, methods and attention sentences.

- [ ] **Step 1:** Failing tests with a stubbed `fetch`: every attention kind renders its sentence; the empty state; `live: null` reads "Không đọc được"; search puts `q` in the URL and resets the page; ban sends the trimmed reason once on a double click; delete stays disabled until the text matches, in another letter case too, and by phone number for a phone-only account; a 409 stays in the dialog as Vietnamese text; an admin row has no menu; the audit list appends the next page.
- [ ] **Step 2:** Implement. **Step 3:** `pnpm vitest run apps/admin --maxWorkers=2`, `pnpm typecheck`, `pnpm admin:build`.
- [ ] **Step 4:** Commit `feat(admin): the overview, accounts and audit screens`.

---

### Task 7: README, and trying it for real

**Files:** Modify `README.md`, `docs/agents/domain.md` only if it lists the apps.

- [ ] **Step 1:** README section "Admin dashboard": `ADMIN_EMAILS`, an account with a password, `pnpm admin:build` then `pnpm dev`, `pnpm admin` for development, why it opens only on this machine, and shared sign-in with the passenger web on `localhost`.
- [ ] **Step 2:** With `DATABASE_URL=pglite:<scratch>` and another `PORT`: `scripts/smoke.sh`; sign in, ban, sign in as the banned account, lift, delete, by Playwright; `/admin` through the LAN address is 404.
- [ ] **Step 3:** Screenshots at 1280 and 1440 px, light and dark, and at 130 % text; measure every font size (≥ 14 px) and look for overflow.
- [ ] **Step 4:** Full `pnpm test --maxWorkers=2`, `pnpm typecheck`, `pnpm admin:build`; commit `docs: running the admin dashboard`.
