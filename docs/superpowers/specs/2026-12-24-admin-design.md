# Admin dashboard: see what is wrong, and fix it there

Date: 2026-12-24
Status: approved by the owner. Built in three PRs; this branch is PR 1. Items marked *(call)* are my decisions, so they are easy to find and overturn.
Related: ADR-0010 (admin dashboard), ADR-0003 (live status), ADR-0005 (accounts), ADR-0007 (real data).

## 1. Intent

The owner runs the service alone, from one laptop. Today that means the command line (`pnpm demo`, `pnpm ingest`) and one shared key. Nothing shows whether the data is broken, accounts cannot be managed, and an incident cannot be entered by hand.

Opening `http://localhost:3000/admin` must show within seconds what needs attention, and let the owner deal with it there.

## 2. Scope

| PR | Contents |
|---|---|
| 1 | Access, sign-in, overview, accounts, audit log |
| 2 | Timetable source, demo scenario |
| 3 | Incidents, delays, news. Needs `feat/incident-news` |

Out of scope: use from another machine or the Internet (needs HTTPS and a second factor), several permission levels, editing stations or times, reading chats, charts, incidents off the North–South line.

## 3. Access

Every request to `/admin` and `/admin/*` passes these checks in order. `/admin/api/*` also passes the fourth.

1. `ADMIN_EMAILS` is empty: 404. Off by default, like `OPS_KEY`.
2. The connection does not come from a loopback address: 404. The address is `forwardedClientIp` over `socketIp`. *(call)* A request that carries `Forwarded`, `Via`, `CF-Connecting-IP`, `X-Real-IP` or any header whose name starts with `X-Forwarded-` is also refused, whatever `TRUST_PROXY_HOPS` is: a tunnel such as `cloudflared` connects from loopback, and the README tells people to use one. The page is for a browser that talks to the server directly.
3. `Host` is not `localhost` or `127.0.0.1` (any port): 404. This stops DNS rebinding. An `Origin` that is not `http://<Host>`: 403 `ADMIN_ORIGIN`. This stops cross-site requests, also from the passenger web on port 8081.
4. No valid session: 401 `UNAUTHENTICATED`. The session's email is not verified or not in `ADMIN_EMAILS`: 403 `ADMIN_ONLY`.

- Sign-in uses the existing `/api/auth/sign-in/email`. Permission lives only in `.env`, so no API can grant it.
- A phone on USB (`adb reverse`) also looks like loopback; check 4 stops it.
- Browsers share cookies between ports of `localhost`, so signing in to the admin page also signs in the passenger web on that browser, and signing out signs out of both.
- `/ops/*` and the CLIs stay as they are.

## 4. Bans

- Better Auth's `admin` plugin supplies the columns and refuses a new session for a banned account (`BANNED_USER`).
- All 15 of its HTTP routes are switched off with `disabledPaths`, among them impersonation and set-password. A test compares that list with the plugin's endpoints, so an upgrade cannot open one.
- Our own routes do the work, so every action is logged.
- A ban deletes the account's sessions in the same transaction. A sign-in under way at that moment can still leave a session, so `/chat` and `/admin/api` refuse a banned user (by the real clock) like a request without a session.
- A ban also holds for an account whose email was never confirmed: a Google sign-in with that address does not remove it, as it does other unconfirmed sign-ups. If a stranger made and lost that account, its real owner has to ask the operator, who deletes it.

## 5. Screens (PR 1)

Vietnamese only. Brand colours and Be Vietnam Pro, light or dark by the system, no text under 14 px, usable by keyboard. No charts.

- **Tổng quan**: what needs attention first; when there is nothing, it says so. Then what is running, how fresh the data is, and the latest actions. One failing part must not blank the page.
- **Tài khoản**: search by name, email or phone, with or without accents, a phone number also by a part of it and with any separators (the digits may be anywhere in the number, and a leading 0 may also stand for the +84); pages of 20; sign-in methods; number of live sessions; the last activity, which can be up to a day behind (a session is renewed at most once a day), as the page says. Actions: sign out everywhere, ban with a reason, lift a ban, delete after typing the email again (or the phone number for an account that has only one). Deleting a banned account also ends the ban, and the dialog says so. On an operator's account the only action is to lift a ban: someone banned and later listed in `ADMIN_EMAILS` would be stuck otherwise. A search or a reason is one line of text: control characters are refused (400), and the page turns them into spaces. Tokens, password hashes, IP addresses and user agents are never returned.
- **Nhật ký**: who, when, what, on what.

### What needs attention (PR 1)

| Kind | When |
|---|---|
| `no_timetable` | The database has no usable timetable |
| `demo_clock` | The demo clock is on |
| `source_failing` | A source that is on has failed 3 or more times in a row |
| `source_stale` | A source that is on last succeeded more than 3 of its periods ago, and is not failing. Not reported while the demo clock is on: nothing is fetched then |
| `timetable_rejected` | The newest timetable seen was refused |

A part of the overview that cannot be read is named as unreadable, and the page never says that nothing needs attention while there is one.

## 6. Audit log

`admin_audit` has no foreign key to `user`, so an entry outlives the account. The action and its entry are written in one transaction: an action that fails leaves none. *(call)* The account an entry is about is named by its id and a masked email (`ng•••@gmail.com`) or phone number, so deleting an account does not leave the person's address in the log. The operator's own email is stored in full.

The console is a log too: a failed query is printed with its SQL and the reason, never with its values, which can be emails, phone numbers and ban reasons.

## 7. PR 2 and PR 3

PR 2 moves the logic of `/ops/scenario/*` and `/ops/ingest/*` into functions that both the CLI routes and the admin routes call, and adds the Dữ liệu and Demo screens and a banner while the demo clock is on. A refused timetable can be seen, not forced in.

PR 3 adds `origin: 'staff'` incidents: a named source is required and shown to passengers, the time is always the moment of publishing, stages only move forward, and a preview shows the affected trains and the notices before anything is published. Writing real data while the demo runs is refused (409 `DEMO_RUNNING`).
