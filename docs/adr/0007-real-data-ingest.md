# 7. Real data: official timetable and incident news, published automatically

Date: 2026-12-22

## Status

Accepted. Built in two steps: the timetable (point 4) first, then the news. The news is off by default, and stays off until it has met the goal under Accuracy and has run 48 hours in shadow. It amends ADR-0003 point 3: the operations feed is no longer only simulated.

## Context

ADR-0003 computes live status from the timetable and an operations feed, and left room for a real one: "a real feed would write the same rows". A check of public sources on 2026-12-22 found the official timetable as JSON and incident reports as newspaper articles. It found no GPS positions, no delay minutes and no incident API. The sources and their terms are in `docs/research/live-data-sources.md`.

## Decision

1. **Two kinds of source.** The official timetable (`giotaugiave.dsvn.vn`, every 6 hours), and incident news from the Tuổi Trẻ, VnExpress and Báo Chính phủ RSS feeds (every 10 minutes) and the `vr.com.vn` home page (every 30 minutes).
2. **Replace the writer, not the system.** Ingestion runs inside `apps/api` and writes to the tables the engine already reads. `runState`, notices and SSE stay as they are. The Hải Vân scenario still runs, kept apart from real data by `scenario_id`: the demo sees only scenario rows.
3. **News is published automatically.** No person approves it. Code checks take that place:
   - A keyword filter picks candidate articles; an LLM extracts fields from each.
   - The LLM never writes passenger text. Titles and update messages come from fixed templates, the source name and the article title.
   - Km markers and delay minutes are read by code from the quoted sentence, not taken from the LLM's numbers.
   - A second, independent reading tries to refute what is about to be published; it does not see the first one's answers. Anything it does not confirm is not published, and a delay it does not confirm is dropped.
   - When a quote was a poor choice (no place in it, an unclear place, a place on another line, or no proof of the stage), the first reading is asked for once more, with one line in our own words on what was wrong. The new answer replaces the first and passes every check; the two are never merged and there is no third try. An article costs at most 3 questions per sync, of the 10 a sync may ask.
   - Only a current incident that disrupts trains on the North–South line is published.
   - The article is at most 12 hours old (10 minutes of tolerance for a future time), and the date the incident occurred is within 2 days, so retrospectives and mentions of old incidents are not published. One exception: when the sentence on the stage dates the reopening today or yesterday, the closure may have begun up to 30 days before.
   - The quotes for the location and the stage appear verbatim in the article.
   - "Open again" needs a completed form ("đã thông tuyến"), or a past time or the length of the closure in the same statement ("thông tuyến lúc 9h", "sau 2 giờ"). Every other part of the sentence must be of a known harmless form, so an unclear or limited one ("cho tàu hàng") is refused. A time later than the publish time does not count; when the article gives only its day, no time of that day does.
   - The sentence on the reopening may name no line, station, pass or km that the sentence on the place does not share. For a closure of more than 2 days it must also share a place or name the event. The second reading asks separately whether the line was already open, open for all trains, still open, and open at the place of the event.
   - A place at a station that only another line has, such as Quy Nhơn or Phan Thiết, is refused, and so is a km when the title or the sentence has such a name or a train of another line (SE29), unless it fits a main-line station named there: those lines count their km from their own start. A freight train is on no list and proves nothing.
   - A location resolves from a km marker or a station. A km marker lies within 0–1726 and, when a station is also named, or the train has just left or passed one, at most 60 km from it, or 20 km from a small station where no passenger train stops. A marker without "km" needs the railway before it in its clause. A station that people or trains go to ("đưa ra ga Bình Thuận") is no place.
   - A delay counts only if the train code is that of a train on the North–South line (ADR-0009) and in the quote, the quote is in the article, the delay is 5–1440 minutes, and the article is at most 60 minutes old and has a time of day. Otherwise the delay is dropped and the incident kept.
   - Reports of one event from two papers become one incident, and a late older article cannot move it back from a reopened line.
   - A wrong "open again" does the most harm, so a reopening opens a closed incident only when three things hold. No other incident, open ones included, was reported within 5 km of the place in the article, by any of its articles; or the article gives one km, and only this incident was reported at a km at most 1 km from it. Everything reported of it fits: the incident and each article merged into it are of the same group of kinds (rain, flood, landslide and fallen tree; or technical and other) and in the place of the reopening, and only news of a section opens a longer section, never news of one km or one station. An incident reported at two places over 1 km apart may be two events, so it is never opened. And the reopening is not from before the day the incident was announced: the day is the one in the sentence on the reopening (not the day on which someone said it), else that of the event; when neither is known, nothing opens. An article with only a date has to give the day by its number, and it has to be after the day of the announcement.
   - Otherwise the article goes to the nearest incident there that is already open, if that is of the same group of kinds, or it is ignored.
   - Known limits: only days are compared, not times, so late news of a reopening in the morning can open an incident at the same place in the afternoon. Some true reopenings are lost; those incidents end by expiry, 24 hours after their last news.
   - An incident with no news of reopening expires after 24 hours, without claiming normal operations.
4. **The timetable is changed only with care.** A fetched timetable is validated and compared with the one in use, and applied only after it has been seen twice the same. Empty data, fewer than 8 trains in total or unknown stations leave the current timetable in place. So does an implausible table: a known train with another origin or terminus or under half of its stops, or any train that does not leave its origin on day 0, averages outside 20–120 km/h, has two stops in a row at the same time, or takes more than 10 hours between two stops in a row.
5. **A rollout switch.** `INGEST_TIMETABLE=off|on` and `INGEST_NEWS=off|shadow|on`, both `off` by default. `shadow` runs every step but publishes nothing.
6. **Attribution and restraint.** Every incident from news shows the source name and link. Article text is not stored. Requests are few, bounded and only to listed hosts; `vr.com.vn`'s `/api` and `/admin` and booking endpoints are never called.
7. **Train positions remain estimates.** "Real time" means a real incident reaches the app about 10 minutes after a newspaper publishes it. Without a report about a run, the app says it is running to timetable ("Theo lịch"), not that it is on time.

## Accuracy

**The goal is not met, so the news stays off.** Measured on 2026-12-25 with `gemini-3.1-flash-lite` on the free tier, one run per case. The goal was set before: no article published that must be refused, and at least 11 of 15 true incidents accepted within 5 km.

| Set | Must be refused, published | True incidents accepted within 5 km | Only as a section of over 10 km |
|---|---|---|---|
| `cases.json`, articles | 0 of 15 | 10 of 15 | 5 of the 10 |
| `cases.json`, made-up sentences | 5 of 20 | 16 of 20, place not compared | not counted |
| `holdout.json`, articles never used before | 0 of 1 | 4 of 11 | 3 of the 4 |

What this says, and what it does not:

- On articles nobody had tuned for, the agent finds about one incident in three. The prompts and checks were changed over seven runs on `cases.json`, so its 10 of 15 is too kind. The hold-out set was run once; now that its results are known it cannot serve as unseen again.
- Nothing wrong was published from a real article, but 0 of 16 does not mean never: the true rate could still be about 17 % (95 % upper bound). The hold-out set has one article to refuse, so it says little about this.
- The five made-up sentences are partly or not yet done repairs near Huế. All were published as still being handled, none as open again.
- In the hold-out set four of the seven misses had no place the code could take from the quote.
- The same article can be judged differently from run to run: the run before accepted 11 of 15.
- Not measured: the choice of articles by keyword, articles with only a date, which incident a report is merged into, delay minutes, and the time from publication to the app.

Before `INGEST_NEWS=on`: a new set of unseen articles, with enough that must be refused, that meets the goal; then 48 hours in `shadow`. Only this model was measured, so `shadow` and `on` need `GEMINI_MODEL_NEWS=gemini-3.1-flash-lite`, on the free tier only.

## Considered options

- **Passenger GPS.** Deferred to a separate plan. ADR-0003 rejected passenger reports as unverified, which contradicts the goal of accurate information; that plan must answer this concern.
- **A person approves each item.** The owner chose automatic publishing, so the checks above stand in for review.
- **Interpolation from the timetable only**, with no real reports. This is what a third-party train map does; it cannot tell passengers about a real incident.

## Consequences

- With no reviewer, a wrong extraction can reach passengers. `pnpm ingest retract` withdraws it.
- Coverage depends on what newspapers report, and on their pages and feeds keeping their shape. Article text is read only from the known layout of each outlet: a redesign stops that outlet until the code follows.
- Small stations come from OpenStreetMap (`data/curated/main-line-places.json`). An article that names only a station missing there, and no km, is not published.
- News marks the trains that had the place ahead of them when it came out. The newspaper rarely says which trains are held up, so the app says "may be affected".
- An update that keeps the stage sends no notice. If a blockage lasts longer than a day, followers of trains that leave more than 24 hours after the first notice see it on the train's page only.
- After a line has reopened, a second incident at the same place within 6 hours is taken for an old report and missed.
- News from `vr.com.vn` carries a date but no time of day.
- A train added to the official timetable is assumed to run every day, because the source gives no operating days.
- Ingestion compares times with the real clock, never the demo clock.
