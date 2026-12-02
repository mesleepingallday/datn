# M3a — AI Assistant (Gemini tool use, streaming chat, bubble)

> For agentic workers: execute with superpowers:subagent-driven-development (user preference: Sonnet/Opus subagents implement, review after each task). Model tag per task. First save this plan as `docs/superpowers/plans/2026-12-02-m3a-assistant.md`.

## Context
M1 is merged; M2 (app shell + MapLibre) is done on `feat/m2-app-shell`, not pushed. The roadmap's next milestone is M3, the AI assistant, which is the centerpiece of the thesis. Decisions from the grilling session (2026-12-02):
- Close M2 first: push and open the M2 PR; the DNS-independent map work goes to M2 follow-ups (M6).
- LLM: **Gemini via a Google AI Studio API key (free tier)**, behind a provider-neutral `LlmClient` with a scripted fake for tests and demo replay. This replaces "Sonnet 5.5 for chat" from the spec → ADR-0002.
- The assistant uses **tool use against the DB**, never text-to-SQL; every train time comes from a tool. Answers are only about trains, stations, timetables and booking links; out-of-scope questions get a polite refusal plus suggestions; intermediate arrivals are said as "estimated".
- Conversation history is held by the app and sent each turn; the server is stateless; turns are capped.
- UI: a new **Assistant tab as the first tab**, plus a **floating chat bubble at the bottom-right** on every other screen that toggles a chat window. Both share one conversation.
- Answers stream as text, with a status line while a tool runs ("Đang tra lịch tàu…"); train codes in answers are tappable and open train detail. Rich cards → M3b.
- Data stays as is: no auto-crawl (M5 stays diff-report-only). The SE1/SE4/SE7 spot-check is a user step before the M3b eval.
- Illustration assets are generated with **Codex CLI, model `gpt-6-astra`, reasoning effort low**.

Scope M3a: `/chat` SSE, agent loop, 5 tools (`search_trains`, `get_train`, `get_station`, `nearest_stations`, `booking_link`), Gemini adapter, fake, chat UI (tab + bubble), assets, ADR + glossary.
Out (M3b): eval set (~30 Qs), token/cost tuning, rich cards, transcript replay mode, Claude/Ollama adapters.

## Key existing code to reuse
- `apps/api/src/app.ts` — `createApp(db)`, `ApiError`, `resolveOrThrow`, `parseQuery`, search/nearest logic (inline in routes; extract, don't duplicate).
- `apps/api/src/stations.ts` — `resolveStation` (found / none / ambiguous), `filterStations`, `haversineKm`.
- `@vr/db` — `listStations`, `getStation`, `getTrain`, `listTrains`, `loadTrainsServing`.
- `@vr/core` — `searchJourneys`, `stationCalls`, `vnToday`, `isValidLocalDate`, `formatVnLocal`, `toInstant`.
- `apps/mobile/src/lib/api.ts` (`ApiError`, error envelope), `src/state/settings.tsx` (`useSettings().apiUrl`, `lang`), `src/state/queries.ts`, `src/lib/i18n/{vi,en}.ts` + parity test, `src/theme.ts` (`colors`, `space`, `TOUCH`).
- Expo SDK 58: use `fetch` from `expo/fetch` for streaming response bodies (RN's global fetch does not stream).
- Gemini SDK `@google/genai`: `ai.models.generateContentStream({ model, contents, config: { systemInstruction, tools: [{ functionDeclarations }], maxOutputTokens } })`; function declarations use `parametersJsonSchema`; results go back as `functionResponse` parts.

## Tasks

### Task 0 — Close M2 [Sonnet]
1. Append to `docs/superpowers/plans/2026-11-26-m2-followups.md` → "Demo / build": serve glyph PBFs from the API, document a fallback tile URL, `LogBox.ignoreLogs(['MapLibre Native [ERROR]'])`.
2. Commit, `git push -u origin feat/m2-app-shell`, `gh pr create` to `main` (PR body via mattpocock-skills:pr).
3. **User** merges the PR. Then `git checkout main && git pull && git checkout -b feat/m3a-assistant`.
4. Save this plan into `docs/superpowers/plans/` and commit.

### Task 1 — ADR-0002 + GLOSSARY [Opus]
- `docs/adr/0002-assistant-llm-provider.md`: provider-neutral `LlmClient`; Gemini free tier first (no card needed, function calling + streaming); tool use not text-to-SQL (no made-up times; the NVIDIA auto-ontology text-to-SQL approach was considered and rejected); history held by the client; free-tier caveats (rate limits; prompts may be used for training, so no personal data); model name from env.
- Create `GLOSSARY.md` (domain terms only, no implementation): Assistant (Trợ lý), Conversation, Turn, Service date, Boarding date, Operating days, Estimated arrival, Station code, Booking link.

### Task 2 — Shared query services [Sonnet]
Files: new `apps/api/src/services.ts`; modify `apps/api/src/app.ts`.
- Extract from routes into plain functions returning data or a typed error (`{ ok: false, code, message, candidates? }`): `searchTrips(db, {from, to, date?})`, `trainByCode(db, code)` (code normalization `"SE 1"`→`SE1`), `stationDetail(db, code)` (station + `stationCalls`), `nearestStations(db, lat, lng, limit)`.
- Routes call them and map errors to `ApiError` exactly as today. Existing `apps/api/test/api.test.ts` must pass unchanged (refactor guard). Add unit tests for the services.

### Task 3 — LLM port, fake, tools [Opus]
Files: `apps/api/src/assistant/llm.ts`, `fake-llm.ts`, `tools.ts`; tests in `apps/api/test/assistant-*.test.ts`.
- `llm.ts`: `type LlmMessage = { role: 'user' | 'model'; parts: LlmPart[] }`, `LlmPart = text | toolCall{id,name,args} | toolResult{id,name,result}` plus opaque `raw?: unknown` (provider content kept verbatim, needed for Gemini thought signatures). `interface LlmClient { stream(req: { system: string; messages: LlmMessage[]; tools: ToolSpec[]; maxOutputTokens: number }): AsyncIterable<LlmEvent> }`, `LlmEvent = {type:'text',delta} | {type:'tool_call',id,name,args} | {type:'end', raw?}`. `LlmError` with `code: 'RATE_LIMITED' | 'UNAVAILABLE' | 'BAD_RESPONSE'`.
- `fake-llm.ts`: `ScriptedLlm(steps)` — each `stream` call pops the next step (text deltas and/or tool calls); records requests for assertions.
- `tools.ts`: `ToolSpec = { name, description, input: zod schema, run(db, args, ctx:{today}) }`; JSON schema via `z.toJSONSchema`. Tools: `search_trains(from, to, date?)`, `get_train(code)`, `get_station(code_or_name)`, `nearest_stations(lat, lng, limit?)`, `booking_link(from?, to?, date?)` → official booking URL (dsvn.vn) plus a note that booking happens there. Results are compact JSON with VN local `HH:mm` + `YYYY-MM-DD`, `dayOffset`, `arrivalIsEstimate`; errors returned as `{ error: {code, message, candidates?} }` (never thrown) so the model can ask the user to clarify an ambiguous station.
- Tests: each tool against the seeded test DB (reuse the api test DB setup); invalid args → error object.

### Task 4 — Agent loop + prompt [Opus]
Files: `apps/api/src/assistant/agent.ts`, `prompt.ts`.
- `prompt.ts`: `systemPrompt({ lang, today })` — role; reply in the user's language (`lang` as hint); only trains/stations/timetables/booking; every time must come from a tool, never guessed; intermediate arrivals said as "dự kiến / estimated"; refuse out-of-scope politely with 2–3 suggestions; dates resolved against `today` (Asia/Ho_Chi_Minh); mention train codes as plain `SE1` (the app linkifies them); compact station list (code + vi/en names) for grounding.
- `agent.ts`: `async function* runAgent({ llm, db, history, lang, now })` yields `AgentEvent = {type:'text',delta} | {type:'tool',name,phase:'start'|'end'} | {type:'done'} | {type:'error',code}`. Loop: stream → collect tool calls → run tools → append model content (raw) + tool results → repeat; max 4 tool rounds, then a final answer without tools. Caps: last 12 turns, 1000 chars per user message, `maxOutputTokens` 1024.
- Tests (ScriptedLlm): plain answer; one tool round; ambiguous station → model receives candidates; tool-round cap; `LlmError` → `error` event; system prompt contains today and lang.

### Task 5 — Gemini adapter [Opus]
Files: `apps/api/src/assistant/gemini.ts`; `apps/api/package.json` (+`@google/genai`); `apps/api/.env.example`; `apps/api/package.json` scripts use `tsx watch --env-file-if-exists=.env src/server.ts` (check `.gitignore` covers `.env`).
- Maps `LlmMessage` ↔ Gemini `Content` (role `user`/`model`, `functionCall`, `functionResponse` with matching id/name); model turns replayed from `raw` when present. Streams text chunks as `text` events, `chunk.functionCalls` as `tool_call`. Maps HTTP 429 → `RATE_LIMITED`, network/5xx → `UNAVAILABLE`.
- Env: `GEMINI_API_KEY`, `GEMINI_MODEL` (example `gemini-3.8-flash`; user picks a free-tier model in AI Studio), `LLM_PROVIDER=gemini|fake`.
- Unit test mapping functions with a stubbed SDK client (no network). Live test only behind `GEMINI_LIVE=1` (skipped by default).

### Task 6 — `/chat` SSE route [Sonnet]
Files: `apps/api/src/app.ts` (`createApp(db, { llm?: LlmClient })`), `server.ts` (build llm from env; none → `/chat` returns 503 `ASSISTANT_UNAVAILABLE`).
- `POST /chat` body zod: `{ messages: {role:'user'|'assistant', text}[] (1..24, last is user), lang: 'vi'|'en' }` → 400 `INVALID_BODY`. Response via Hono `streamSSE`: events `text`, `tool`, `done`, `error` (JSON data). Abort on client disconnect.
- Tests with ScriptedLlm: event order, 400, 503, error event.

### Task 7 — Illustration assets via Codex [Sonnet runs the commands]
- Run from repo root, one image per call:
  `codex exec -m gpt-6-astra -c model_reasoning_effort=low --skip-git-repo-check "Generate a PNG image: <prompt>"`
  Output lands in `~/.codex/generated_images/<session>/exec-*.png`; copy the newest into `apps/mobile/assets/images/assistant/`.
- Images (flat, friendly, brand blue `#0B6BCB`, white/transparent background, no text): `avatar.png` (assistant mascot head, 512×512), `bubble.png` (chat bubble + small train for the FAB, 256×256), `empty.png` (Vietnamese North–South train with a speech bubble, ~1024×768, for the chat empty state).
- Check each by viewing it (Read the PNG); regenerate if it has text/artifacts. Commit `assets(mobile): assistant illustrations`.

### Task 8 — Mobile chat core (pure, tested) [Sonnet]
Files: `apps/mobile/src/lib/sse.ts`, `src/lib/chat.ts`, tests `test/sse.test.ts`, `test/chat.test.ts`.
- `createSseParser()` — feed string chunks, get `{event, data}` (handles split lines, CRLF, multi-line data, comments).
- `streamChat(baseUrl, body, { fetchImpl, signal })` — POST `/chat`, non-2xx → `ApiError` via the existing envelope parsing, else async iterable of `ChatEvent` from the body stream (`TextDecoder`).
- `chatReducer(state, action)` — messages `{id, role, text, status: 'streaming'|'done'|'error', tool?: string}`; actions `send`, `text`, `tool`, `done`, `error`, `reset`. `toRequest(state)` → last 12 turns.
- `splitTrainCodes(text, knownCodes)` → segments `{text}` | `{trainCode}` (matches `SE1`, `SE 1`; only known codes).

### Task 9 — Chat state + UI (tab + bubble) [Sonnet; Opus review]
Files: `src/state/chat.tsx` (ChatProvider: reducer, `send`, `stop` via AbortController, `reset`; uses `expo/fetch`, `useSettings`), `src/components/ChatPanel.tsx`, `src/components/ChatBubble.tsx`, `app/(tabs)/_layout.tsx`, `app/_layout.tsx`, i18n `vi.ts`/`en.ts`.
- Routing: Assistant becomes the landing tab — rename `app/(tabs)/index.tsx` → `search.tsx`, add `app/(tabs)/index.tsx` (Assistant). Grep for `'/'` / `href` usages and update. Tab order: Assistant, Search, Map, Settings.
- `ChatPanel`: message list (avatar on assistant messages), streaming text, tool status line (`assistant.tool.search_trains` → "Đang tra lịch tàu…"), train codes tappable → `router.push('/train/SE1')` (known codes from `useTrains`/network query), input + send/stop, "new conversation", error row with retry (`RATE_LIMITED` / `ASSISTANT_UNAVAILABLE` / `NETWORK` messages), empty state with `empty.png` + 3 suggestion chips ("Tàu Hà Nội → Đà Nẵng ngày mai", "SE1 dừng ở những ga nào?", "Ga gần Huế nhất"). `KeyboardAvoidingView`.
- `ChatBubble`: absolute bottom-right above the tab bar (safe-area aware), `bubble.png`, `TOUCH`-sized; hidden on the Assistant tab (`usePathname`); toggles an overlay chat window (~75% height, rounded, shadow, close button) rendering the same `ChatPanel`; tapping a train link closes the window then navigates. Mounted once in `app/_layout.tsx` inside `ChatProvider`.
- i18n `assistant.*` keys in both languages (parity test passes).

### Task 10 — Docs + milestone review [Opus]
- README: "Assistant" section (AI Studio key, `apps/api/.env`, `GEMINI_MODEL`, free-tier limits, phone checklist below).
- `docs/superpowers/plans/2026-12-02-m3a-followups.md` for deferred findings; add user item: SE1/SE4/SE7 spot-check before M3b eval.
- Whole-branch review (superpowers:requesting-code-review), fix, PR to `main`.

## Verification
1. `pnpm test` and `pnpm typecheck` pass (agent, tools, SSE parser, reducer, route tests all use the fake — no network, no cost).
2. Live API: put the key in `apps/api/.env`, `pnpm dev`, then
   `curl -N -X POST localhost:3000/chat -H "content-type: application/json" -d '{"messages":[{"role":"user","text":"Tàu từ Hà Nội đi Đà Nẵng ngày mai"}],"lang":"vi"}'`
   → `tool` events for `search_trains`, streamed `text`, `done`; times match `/search?from=HNO&to=DNA&date=…`.
3. Phone (S21 Ultra, `adb reverse` 8081/3000, `pnpm mobile`): app opens on Assistant tab; suggestion chip streams an answer; "SE1" is tappable → train detail; on Search/Map/Settings the bubble opens/closes the chat window with the same conversation; English toggle → English reply; out-of-scope question ("thời tiết Huế?") → polite refusal; airplane mode → network error row with retry. Screens checked via `adb exec-out screencap`.
4. Web (`pnpm mobile:web`) chat works the same (secondary).
