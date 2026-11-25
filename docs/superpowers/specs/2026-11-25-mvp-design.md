# Vietnam Railway — MVP Design & Next Steps

## Context
Graduation thesis (datn). Solo developer, defense in < 3 months. The success criterion is a convincing committee demo plus a defendable architecture, not real-user scale. The full production feature list (maps, search, details, tracking, AI assistant, booking redirect) is cut down to an MVP centered on the AI assistant. The repo is empty except for the agent-skills config (GitHub Issues tracker, GLOSSARY.md, docs/adr/).

## Decisions (made by the user)
- **Centerpiece:** AI travel assistant. Other features are kept thin and support it.
- **Data:** a curated, hand-checked North–South dataset (SE/TN trains, ~20 major stations) is the source of truth, plus a small dsvn.vn scraper that demonstrates the collection pipeline.
- **Platform:** one Expo (React Native) codebase for Android/iOS (push notifications) and web export.
- **Language:** Vietnamese first, English toggle. The assistant replies in the user's language.
- **Backend:** all TypeScript (see Architecture).

## Calls made by Claude (the user can correct these)
- The assistant uses **Claude tool use against the structured DB**, not RAG, so it never makes up times. Tools: `search_trains(from,to,date)`, `get_train`, `get_station`, `nearest_stations(lat,lng)`, `create_trip`, `schedule_reminder`, `booking_link`.
- Runtime models: Sonnet 5.5 for chat; Haiku 5.5 for normalizing scraped data and classifying intent.
- Journey tracking is **timetable-simulated** (no real live data source exists).
- Booking is a deep link to dsvn.vn or third-party sites only.
- No full user accounts: anonymous device ID plus saved trips (Expo push token).

## Architecture
```
apps/mobile      Expo + expo-router, react-native-maps (web: leaflet), i18n vi/en
apps/api         Hono: /search, /trains, /stations, /chat (SSE), /trips, reminder worker
packages/db      Drizzle + PGlite (embedded Postgres), seed = curated dataset
packages/scraper Playwright -> raw -> Haiku normalize -> diff vs curated
```
Reminders: a DB job table polled by the API worker, sent via the Expo Push API.

## MVP scope
In: assistant (Q&A, route recommendation, pre-departure checklist, reminders, booking link); A→B search; train/station detail; network map of the North–South line; simulated trip view with upcoming stops and ETA.
Out: carriage/seat maps (stretch goal), nationwide coverage, real-time tracking, accounts, ticket booking.
Anti-goal: a live demo that fails because of the scraper or a hallucinated schedule.

## Roadmap (~11 weeks)
1. W1: monorepo, DB schema, curated dataset seed, ADRs + glossary
2. W2–3: API search/detail plus the Expo shell (search, detail, map)
3. W4–6: AI assistant with tools, streaming chat UI, bilingual responses
4. W7: trips, reminders, push notifications, simulated tracking
5. W8: scraper + Haiku normalization pipeline
6. W9: polish, demo script, eval set of assistant questions
7. W10–11: buffer, thesis report, deployment

## Next steps after approval
1. Write the design doc to `docs/superpowers/specs/2026-11-25-mvp-design.md` and commit it.
2. Review with Fable 5.2 (as the user requested) plus a builder check; bring back only the questions that are the user's to answer.
3. Invoke superpowers:writing-plans to produce the detailed task plan, with each task tagged by model (Haiku, Sonnet, or Opus).

## Verification
The design doc reviewed and approved by the user. The later implementation is verified by the demo script plus an assistant eval set (every answer about a train time must match the DB).

## Builder-review calls (made by Claude after the Fable 5.2 review; open to correction)
- **Schedule model:** stop times are stored as `day_offset` + minutes since local midnight, and all times are in Asia/Ho_Chi_Minh. `search_trains` resolves the date at the boarding station, not at the origin.
- **Push notifications:** an Android EAS development build from W2. Remote push does not work in Expo Go. The web build shows reminders as in-app notices only, with no web push.
- **Maps:** react-native-maps on native and leaflet on web, using platform-split files. The Android Google Maps key is set up in W2.
- **Demo safety:** a demo-clock override plus a pre-seeded demo trip, so simulated tracking always has a train running. Also a recorded backup video and a replayable chat transcript.
- **Deployment:** a skeleton (API + DB + SSE + worker) is deployed by the end of W2, not W10.
- **Reminder worker:** idempotent jobs. The assistant asks the user to confirm before `create_trip` / `schedule_reminder`.
- **Scraper:** offline only. Its output is a diff report and is never auto-merged into the demo DB.
- **Models:** Sonnet 5.5 runs chat and routing. Haiku 5.5 is used only for scraper normalization. Chat turns and tokens are capped, and the system prompt and tools use prompt caching.
- **Geo:** PostGIS only if the host offers it for free. Otherwise, haversine in SQL (there are only ~20 stations).
- **Eval:** about 30 bilingual questions with assertions against the DB, grown from W4 onward.

## User answers after the review
- **Demo device:** an Android phone with a real push notification. iOS is out of scope. Web is a secondary view, with in-app notices instead of push.
- **Budget:** free tier or local only. The defense runs the API, DB and worker on the laptop (PGlite embedded Postgres; no Docker, decided 2026-11-26), with the phone reaching it over the LAN or a tunnel. A free-tier deploy is for convenience only and may sleep. Claude API spend is kept minimal: Sonnet 5.5 with prompt caching, capped tokens, and a cached or replayed transcript as a fallback.
- **Evaluation:** no strict requirement. A ~30-question bilingual eval set with assertions against the DB is enough.
- **Consequence:** the "skeleton deployed by end of W2" goal becomes "local stack plus tunnel proven by end of W2". A free-tier deploy is optional.
