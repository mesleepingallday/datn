# 7. Real data: official timetable and incident news, published automatically

Date: 2026-12-22

## Status

Accepted. Built in two steps: the timetable (point 4) first, then the news. The news is off by default until it has met the goal under Accuracy and has run 48 hours in shadow. It amends ADR-0003 point 3: the operations feed is no longer only simulated.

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
   - A reopening opens an incident only when it can be about no other: exactly one closed incident in reach (5 km) is of the same group of kinds (rain, flood, landslide and fallen tree; or technical and other), is covered by the place in the article if it closes a section between two stations or a range of km, and was not announced on a later day. An article with only a date does not open one announced the same day. For 6 hours after another incident in reach reopened, the article is taken for a late report of that one, unless it covers a closed section. Otherwise the article is ignored: a lost reopening is better than a false one.
   - An incident with no news of reopening expires after 24 hours, without claiming normal operations.
4. **The timetable is changed only with care.** A fetched timetable is validated and compared with the one in use, and applied only after it has been seen twice the same. Empty data, fewer than 8 trains in total or unknown stations leave the current timetable in place. So does an implausible table: a known train with another origin or terminus or under half of its stops, or any train that does not leave its origin on day 0, averages outside 20–120 km/h, has two stops in a row at the same time, or takes more than 10 hours between two stops in a row.
5. **A rollout switch.** `INGEST_TIMETABLE=off|on` and `INGEST_NEWS=off|shadow|on`, both `off` by default. `shadow` runs every step but publishes nothing.
6. **Attribution and restraint.** Every incident from news shows the source name and link. Article text is not stored. Requests are few, bounded and only to listed hosts; `vr.com.vn`'s `/api` and `/admin` and booking endpoints are never called.
7. **Train positions remain estimates.** "Real time" means a real incident reaches the app about 10 minutes after a newspaper publishes it. Without a report about a run, the app says it is running to timetable ("Theo lịch"), not that it is on time.

## Accuracy

To be filled in after the trial: news items found, published and rejected, wrong publications, missed incidents, and the time from publication to the app. Until then no accuracy is claimed. Only `gemini-3.1-flash-lite` has been measured for reading news, so `shadow` and `on` need `GEMINI_MODEL_NEWS=gemini-3.1-flash-lite`, on the free tier only.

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
