# Defense script: live status during an incident

This script demos M4's live status. Vietnam Railways publishes no live data, so the operations feed is simulated. The Hải Vân scenario writes its reports ahead of time, and `pnpm demo next` moves a frozen demo clock forward one step at a time. Nothing appears before its time (ADR-0003).

## Before the defense
1. Put `OPS_KEY=<any secret>` in `apps/api/.env`. The file is git-ignored. Rehearse and present with `INGEST_TIMETABLE=off` and `INGEST_NEWS=off`, after `pnpm db:seed` (step 2), so the timetable is the stored one.
2. Stop the API, then run `pnpm db:seed`. PGlite allows one process at a time. The seed loads the OpenStreetMap track from `data/curated/line-tracks.json`.
3. Start the API with `pnpm dev`, then run `./scripts/smoke.sh`. It should print `SMOKE OK`.
4. Rehearse once: `pnpm demo start`, then `next` until the CLI says the scenario is done, then `pnpm demo reset`. Each `start` uses new ids, so a rehearsal never hides later notices.

## The story
`start` uses today's SE1, the evening train from Hà Nội. The demo clock jumps to 12:29 the next day, when SE1 is south of Huế.

| # | Time | From T0 | What happens | Notice for an SE1 follower |
|---|---|---|---|---|
| 1 | 12:32 | −22 | Heavy rain: SE1 is reported 10 min late | "SE1 chậm 10 phút" |
| 2 | 12:54 | 0 | Fallen tree at Km 765+200 (đèo Hải Vân). SE1 stops just before it | "SE1 đang dừng giữa Lăng Cô và Đà Nẵng …" |
| 3 | 12:56 | +2 | SE4, northbound, stops on the line south of the site | – |
| 4 | 13:06 | +12 | Being handled, reopening expected 13:39 | stage notice |
| 5 | 13:21 | +27 | SE2 is held at Đà Nẵng | – |
| 6 | 13:24 | +30 | Reopening estimate revised to 13:54 | "SE1 dự kiến chạy lại lúc 13:54" |
| 7 | 13:38 | +44 | SE17, southbound (left Huế 11:05), stops on the line just before the site. SE24 is held at Đà Nẵng | – |
| 8 | 13:50 | +56 | Line reopened | stage notice |
| 9 | 13:52 | +58 | SE1 moves again, 68 min late | "SE1 đã chạy lại · Chậm 68 phút. Dự kiến đến Đà Nẵng 14:37." |
| 10 | 13:54 | +60 | SE4 moves again | – |
| 11 | 13:56 | +62 | SE2 leaves Đà Nẵng, 35 min late | – |
| 12 | 13:59 | +65 | SE17 moves again, 21 min late | – |
| 13 | 14:02 | +68 | SE24 leaves Đà Nẵng, 24 min late | – |
| 14 | 14:09 | +75 | SE1 is reported 63 min late | **none**: the change is below the 10-min threshold |
| 15 | 14:24 | +90 | Normal operations | stage notice |

No train crosses the site from 12:54 to 13:50. SE17 is stopped because the timetable brings it there at 13:38, and SE24 because it is due out of Đà Nẵng then. The steps are the same on every weekday. SE11 left Huế before the tree fell and gets to the site at 14:00, after the line reopens, so it runs on time.

## What to say
- **Where the data comes from.** Positions come from the timetable and the latest reports, so they are estimates ("ước tính", "dự kiến"). A real feed from Vietnam Railways could replace the simulated one behind the same interface.
- **Step 14 is the "no noise" rule.** The report still updates the times, but it isn't worth a notification.
- **Ask the assistant** "Tàu SE1 đang ở đâu?" during steps 2–8. It answers from the same engine (`train_status`).
- **Limitation.** The line between Huế and Đà Nẵng is single track. The data has no passing loops, so the simulation doesn't model how SE1 and SE4 would actually cross.
- **Optional: the boarding reminder.** Follow SE1 after opening it from Đà Nẵng's board, so the app knows you board there. When SE1 moves again (13:52) it is due to leave Đà Nẵng at 14:37, 45 minutes later, and the app reminds you to go to the station, right after the notice.

## On the map
- **Bản đồ** shows every train of the seven lines, not only those of the story. Press "Bắc–Nam" to leave the others out, and the incident pin to open its card.
- The demo clock is frozen between steps, so the trains stand still. That is the clock, not a fault: on real time they move each second.
- **Chọn giờ** shows the trains up to 12 hours back or ahead of the demo clock. A moment to come is worked out from what is known at the current step, and the list and a train's card say so ("Dự kiến theo thông tin lúc này"). "Hiện tại" goes back.
- The base map comes from the internet. Without it the railway, stations and trains still show on a plain ground.
- The note under the map says that positions are estimates from the timetable, not GPS, and which day's timetable it is.

## Checking without the app
```bash
curl -s localhost:3000/trains/SE1/live | head -c 600
curl -s 'localhost:3000/incidents?active=1'
curl -N localhost:3000/live/stream      # each `pnpm demo next` shows `event: notice`
```

## Afterwards
`pnpm demo reset` removes the scenario and returns the clock to real time.
