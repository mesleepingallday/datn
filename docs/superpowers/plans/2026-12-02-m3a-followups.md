# M3a follow-ups (deferred findings)

These were set aside during the M3a reviews as safe to wait. Pick them up when the code is next touched.

## User items (before M3b eval)
- Spot-check SE1, SE4 and SE7 against the real timetable (the assistant's answers come straight from the seed).
- Confirm SE1-SE10 run daily (the seed assumes it).
- ~~Run the live Gemini test once with a real key~~ Done 2026-12-02: 2/2 pass with `gemini-3.5-flash-lite`; manual `/chat` checks (search, out-of-scope refusal in English, station trains, booking on "thứ Sáu") gave correct, tool-sourced answers in 1–4 s.
- Verify on the phone: `expo/fetch` streaming works on the device, Android taps on train codes, the keyboard-avoiding view in the chat window, and the FAB offset above the tab bar.

## M3b candidates
- `nearest_stations` needs coordinates the chat does not have: add lat/lng (device location or station list) so "nearest station" can be answered. The empty-state chip was changed to "Ga Huế có những tàu nào?" meanwhile.
- Be Vietnam Pro font (needs `expo-font`, maybe a rebuild); the app uses the system font.
- Tab bar icons are default triangles (pre-existing from M2; needs `@expo/vector-icons`).
- M3b eval: grounding metric - answer contains `\d{1,2}:\d{2}` but no tool ran in that turn.
- Replay mode: a scripted fake `LlmClient` served by the API for a network-free demo (`LLM_PROVIDER` was dropped in M3a).

## api / assistant
- The model sometimes writes markdown links (`[dsvn.vn](https://dsvn.vn)`) that the app shows as raw text. Tell the prompt to write bare URLs, or render links in ChatPanel.
- `LlmRequest` has no abort signal, so an aborted `/chat` does not cancel the in-flight Gemini call.
- `get_station` calls lack `operatingDays`; `get_train` name lookup sits outside the services; `hhmm` wraps at 1440 minutes or more; no `arrivalPublished` hint.
- `server.ts` logs an untrimmed `GEMINI_MODEL`; writing after a client disconnect adds log noise.
- ~~Duplicate `Candidate` type in `app.ts` and `services.ts`.~~ Done in M4: the error helpers moved to `http.ts`, which imports `Candidate` from `services.ts`.
- `services.test.ts` asserts a rounded value with float equality.
- Gemini accepting every JSON-schema keyword in the tool declarations is covered by the live test (it declares the real `toolDecls()`), but still needs one real run.
- PGlite `beforeAll` timeouts under load make some suites flaky.

## mobile
- Chat stream: a malformed `error`/`done` payload is dropped silently.
- Consecutive user turns can reach the server: after Stop before any text arrives, or a new message after an error row (Retry removes the failed user message). Check live that Gemini accepts them.
- `TAB_BAR` height (56) is hardcoded.
- `FlatList` rows of the chat are not memoised.
- Keyboard-avoiding behaviour is only verified on web; confirm on device (see user items).
