# M4 PR 2 — live-status screens on the redesign

## Context
M4 PR 1 (#6) shipped the engine, live API, Hải Vân scenario, assistant tools and the app's pure data layer (`src/lib/{api,live-stream,follows,notify,live-format,maplibre-style}.ts`, hooks `useClock/useLive/useTrainRuns/useTrainLive/useIncidents/useIncident` in `src/state/queries.ts`). The redesign (#7) left slots for it. Today a passenger can only see the scenario by asking Bol. PR 2 puts it on screen so `pnpm demo next` visibly changes the app on :8081 and the phone. Source of truth for scope: `docs/superpowers/plans/2026-12-11-m4-followups.md` ("PR 2" + "Deferred from the PR 1 review") and the M4 plan §Mobile.

Branch `feat/m4-live-screens` from `main`. Rules from the redesign plan hold: tokens only (no hex, no `dark:`), Text variants, `Time` component, ≥48 dp targets, `minHeight` not `height`, pure helpers in `src/lib` with Vitest tests, gate = `pnpm typecheck` + `pnpm test` + `expo export -p web` + screenshots looked at.

## Design direction (frontend-design pass)
The app already has its identity (Be Vietnam Pro, `go` green, Bol pink, arches). Live status must feel like the same app, so the boldness goes into **one element: the live locator** — a horizontal stretch of line from previous to next station, the train as a solid marker at its km, the incident as a notch on the rail, the km label (`Km 765+200`) set large in `text-2xl` as the card's headline rather than a status word. Everything else stays quiet.

- **New tokens** (light / dark, added to `tokens.ts` + `global.css`, contrast-checked with `src/design/contrast.ts` test): `warn` #9A5B00 / #F2B45A, `warn-soft` #FBEFD9 / #3A2A10, `on-warn`. Status = text + colour, never colour alone: on time → `go` on `go-soft`; delayed → `warn`; stopped/incident → `danger` on a new `danger-soft` (#FBE4E1 / #3A1714).
- **Copy:** plain, estimate-honest: "Chậm 25 phút", "Đang dừng ở Km 765+200", "Đến Đà Nẵng dự kiến 14:35 (lịch 13:57)", "Vị trí ước tính · cập nhật 12:54". No all-caps labels, no arrows appended to buttons.
- **Motion:** only the train marker sliding to its new km when data changes (respects `useReduceMotion`), and the LiveBanner sliding in. Nothing else.
- **Demo-time badge:** a small `surface-2` pill "Giờ demo 12:54" in screen headers when `/clock` says `demo: true`.

```
Train detail (TrainHero status slot)        Theo dõi tab
┌──────────────────────────────┐            Tra cứu tàu [ SE1        ]
│ ● Đang dừng · chậm 38 phút   │            SE1 SE2 SE3 … SE10 (chips)
│ Km 765+200                   │            Đang theo dõi
│ Huế ──●────╳──── Đà Nẵng     │             SE1 12/12  ● Đang dừng
│ Đến Đà Nẵng dự kiến 14:35    │             đến Đà Nẵng 14:35 dự kiến
│ ⚠ Cây đổ · đang khắc phục  › │            Sự cố đang diễn ra
│ Vị trí ước tính · 12:54      │             ⚠ Cây đổ · đèo Hải Vân  ›
└──────────────────────────────┘
```

## Tasks (subagent-driven, review after each)
1. **Tokens + live primitives** [Sonnet] — tokens above; `src/components/live/StatusPill.tsx` (tone from `statusTone`), `LiveLocator.tsx` (reuse `components/line/LocatorBar.tsx` geometry where it fits), `DemoClockBadge.tsx`; i18n namespaces `live`, `track`, `incident`, `notify` in vi+en (parity test); errors `RUN_NOT_FOUND`, `INCIDENT_NOT_FOUND`; `assistant.tool.train_status|incidents`; demo question as a Bol suggestion pill. Reference keys: commit `de76a9d`.
2. **Providers** [Opus] — `src/state/live.tsx` `LiveProvider`: stream via `streamLive` + `nextBackoffMs`, 30 s heartbeat watchdog, read `clock` events + `speed`/`epoch` (extend `live-stream.ts`, with tests), `focusManager`↔`AppState`, invalidate `[apiUrl, …]` live keys, `/notices?since=` catch-up, cursor reset on epoch change, server-clock offset. `src/state/follows.tsx` `FollowsProvider` on `lib/follows.ts`, AsyncStorage `vr.follows` with the notice cursor. Mount in `app/_layout.tsx`.
3. **Train detail + results chip** [Sonnet] — `app/train/[code].tsx`: run picker (`useTrainRuns`), status card in `TrainHero.status`, Timeline rows `expected`/`passed`/`here` from `useTrainLive`, follow button, `service` param; `app/results.tsx`: `StatusPill` in `JourneyRow.status` joined from `useLive` by train + service date. Search "today" from server clock.
4. **Theo dõi tab + incident page** [Sonnet] — `app/(tabs)/track.tsx` between Home and Map (`(tabs)/_layout.tsx`, Sidebar, `TabIcon`, `TAB_ROUTES` in `ChatBubble.tsx`); `app/incident/[id].tsx`: stage stepper (real sequence → numbered is legitimate), location km + section, expected reopening, affected runs, update timeline.
5. **Map overlays** [Sonnet; Opus review] — `NetworkMap.types.ts` + native/web: OSM track into existing `track` source, train dots (status colour + code in selection card, no glyph labels), incident pin, keep stale data on refetch failure, ODbL attribution; poll only while focused.
6. **Notifications + banner + settings** [Opus] — check expo-notifications API with Context7 first; `npx expo install expo-notifications` + plugin in `app.config.ts`; `src/state/notifications.native.ts` / `.web.ts` (channel `train-updates` before permission, one notification per run collapsed per step, dismiss on epoch change, tap → train detail inside root stack); `src/components/LiveBanner.tsx` (in-app, web too); Settings "Thông báo" row.
7. **Docs + verify + PR** [Opus] — README live section + checklist, follow-ups doc updated, whole-branch review, PR to main.

## Verification
1. `pnpm typecheck`, `pnpm test`, `npx expo export -p web`.
2. API running (`pnpm dev`), `pnpm demo reset && pnpm demo start`; Playwright screenshots (390×844 and 1280×800, light + dark) of Theo dõi, train SE1 detail, results HNO→DNA, incident page, map — then `pnpm demo next` ×3 and re-shoot: status card, timeline and banner must change.
3. Phone (user step): one new EAS dev build with expo-notifications, `adb reverse` 8081/3000; follow SE1, each `next` updates one notification in place; tap opens SE1.
