# PR 1: finish the news agent (implementation plan)

Spec: `docs/superpowers/specs/2026-12-24-ai-agents-backend-design.md`. Continues Tasks 7–10 of `2026-12-22-real-data-ingest.md`, whose Global Constraints still apply. Branch `feat/incident-news`, PR base `feat/network-map`.

## Global constraints

- Tests never call the real network or real Gemini, except `*.live.test.ts` with `GEMINI_LIVE=1`.
- Gemini free tier only. No billing account.
- News concerns the North–South line only.
- The Hải Vân scenario behaves the same with real news in the database.
- `INGEST_NEWS` defaults to `off`.
- Public repo: no keys, no full article text. An excerpt is at most 400 characters.

### Task 1: Close Tasks 7–9

**Files:** the uncommitted work in `apps/api`, `packages/core`, `packages/db`, `apps/mobile`; `apps/api/src/ingest/news.ts`, `apps/api/test/ingest-news.test.ts`.

- [ ] Test: when the second check does not confirm the delays, the incident is published and no `run_events` row is written; when it does, the delay is written. See it fail.
- [ ] `news.ts`: take `delaysConfirmed` from `verifyDraft`; drop the draft's delays when it is false, also from the stored extraction, so the ops view shows what was published.
- [ ] Full tests and typecheck clean; review; commit API, core and db apart from the app.

### Task 2: Merge `feat/network-map`

- [ ] Merge, resolve `prompt.ts`, `tools.ts`, `live/service.ts`, `live-queries.ts`, `packages/db/src/index.ts` and two test files. Keep both sides' behaviour.
- [ ] News only matches trains and stations of the North–South line. A train on another line never appears in `affected` of a news incident, has no `routeIncidentIds`, and its code in an article gives no delay. Test each.
- [ ] Migrations: one linear history. If numbers clash, regenerate with `pnpm db:generate`.
- [ ] Hải Vân tests pass unchanged. Full tests and typecheck clean; review.

### Task 3: The accuracy set

**Files:** `data/eval/news/cases.json`, `apps/api/test/news-eval.live.test.ts`, and a test without network that checks the file's shape.

- [ ] 15 real incidents (all kinds and stages) and 15 real articles that must be rejected (retrospective, metro, other line, accident that delays no train, ticket sales, drill). Each: url, title, `publishedAt`, excerpt of at most 400 characters, expected result; an incident also has its km and stage.
- [ ] The 40 trial sentences (R38) with their expected result, marked as sentences, counted apart from the 30.
- [ ] The live test runs extract → gate → verify with `now` set just after publication, waits between calls to stay under the free limit, resumes after a quota error, and prints per case the result, the reason and the km error, then precision and recall.
- [ ] **Condition:** 0 of 15 rejected articles published; at least 11 of 15 incidents accepted within 5 km. If not, fix the prompt or the checks and measure again. Never lower the bar or change a case to fit.
- [ ] Record the numbers, model and date in ADR-0007.

### Task 4: Whole flow, docs, PR

- [ ] Integration test: a fake RSS feed goes through the whole flow and gives one incident, one `notice` on `/live/stream` and the outlet's name in `/incidents/:id`.
- [ ] README: how to turn it on, how to retract, and to set both switches to `off` for the defence. ADR-0007 status: the news parts are built.
- [ ] Final review of the branch, push, PR with base `feat/network-map`.
- [ ] 48 h in `shadow` with its own database and port. The owner looks at the result before `on`.
