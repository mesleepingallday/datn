# Boarding reminder (nhắc ra ga)

Date: 2026-12-24. Status: approved.

## Why

A passenger who follows a run hears from the app only when something goes wrong. Nothing tells them that it is time to pack and leave for the station, which every trip has. This is the "nhắc giờ đi" half of backlog item N01.

## What the passenger gets

45 minutes before a followed run is expected to leave the station where they board, the phone reminds them, once.

| Train | Title | Body |
|---|---|---|
| On time | SE1 rời Huế lúc 10:30 | Nếu đi, hãy chuẩn bị hành lý và ra ga. |
| 5 or more minutes late | SE1 rời Đà Nẵng lúc 14:37 | Tàu chậm 68 phút. Nếu đi, hãy chuẩn bị hành lý và ra ga. |

The title gives the clock time, not "in 45 minutes", so it stays true when the phone delivers it late. Tapping it opens the run. English has the same two texts.

## Rules

- **Boarding station:** the one chosen when following. A search gives it, and so does opening a train from a station's board, which opens the run that leaves there next, a late one included. A train looked up by its code has none, so its first station counts; the run shown has left that station, so there is no reminder unless the passenger picks a later run.
- **Late train:** the reminder moves with the expected time.
- **Train stopped with no known restart time:** no reminder until there is a time again.
- **Followed with less than 45 minutes left:** reminds at once. When the app is just asking whether it may notify, which it does at the first follow, the reminder waits for the answer and then goes by the time the train is expected at by then.
- **Once per followed run.** A new delay after the reminder does not repeat it (the delay has its own notice), also when the phone gave it with the app closed. The phone does not ring twice for it; only a reminder that may not have been seen comes back, in the banner (see How it works). Unfollowing takes the reminder out of the tray, and following again starts afresh. So does a new demo scenario, so a rehearsal does not use up the reminder.
- **No reminder** when the train has left the station, when the run is no longer followed, or when "Thông báo" is off in Settings.
- **Beside the notices, not instead of them:** its own line in the phone's tray. In the app's banner it waits until a notice on screen is done.

## Goals and non-goals

- Goals: works with the app closed and without a server push; tells the truth about the time; can be shown in the Hải Vân demo.
- Non-goals: a get-off alarm (the other half of N01), a different lead time or a switch per trip, a line on the train page saying when the reminder comes, remote push.
- It would be a failure if it gave a time the app already knows is wrong, came twice, or came for a train the passenger no longer follows. It must never make a followed run look like a ticket ("vé").

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. The phone's own alarm (chosen)** | When a run is followed, the app hands the phone a local notification for that moment and moves it when the expected time changes | Comes with the app closed and after a restart. With the app closed the phone cannot learn of a new delay, so it may come early |
| B. A timer in the app | The app waits and shows the reminder itself | Simplest, but silent once the app is closed, which is when a reminder matters |
| C. Push from the server | The API sends it through Firebase | Knows every delay with the app closed, but needs Firebase, device tokens and a server that is always on. ADR-0003 put remote push off |

A also keeps a timer (B) while the app is open, because it needs one there anyway: for the web, for the banner, and for the demo clock, which jumps and means nothing to the phone's alarm.

## How it works

- `reminderFor` (pure) turns a follow, the live run and the server time into one of: left, unknown, wait, due.
- Real time: while waiting, the phone holds the alarm. Five seconds before it would go off, an open app takes it back and shows the reminder itself. An app started without a connection knows no times, so there the phone shows the alarm with its sound, although the app is open.
- The phone does not tell the app that an alarm went off. So the app notes when each one is due and keeps that over a restart (`vr.alarms` in AsyncStorage), until the passenger unfollows the run. An alarm has gone off when its time is over, the phone no longer holds it, and the app may notify. It is then not set again, whatever time the train is expected at now.
- What the app still does about one that went off depends on what became of it. In the tray, or opened from there: the passenger has it, so nothing more comes. Gone: it was swiped away, or never came because the phone was off or had stopped the app. These look the same, so the app shows only its banner, once, when 45 minutes are left to the time the train is expected at by then, and puts nothing in the tray.
- Taking an alarm for given that nobody saw would cost the passenger the reminder. So three kinds do not count as gone off and are set to the time that is right now: one that is gone before its time was lost, one the phone still holds after its time is late, and one that went off while the app may not notify was dropped by Android, unseen.
- Asking for the permission is one question from the tap on "Theo dõi" to the last answer: the app's own dialog, then the phone's. A dialog that goes away without an answer ends it too. The app does not ask when it has just left the screen, because React Native drops such a dialog without a word.
- Demo time: no phone alarm. The app looks again at every clock step and reminds when due. It never judges a run that is still being fetched, or could not be, because the old times with the new clock would remind wrongly.
- "Reminded" is stored on the follow with the epoch it belongs to, so a restart does not repeat it.

## Limits

- Android 12 and later deliver an alarm up to an hour late unless the app may set exact alarms. The permission is declared in this change and works from the next EAS build. Until then the reminder is on time only while the app is open.
- `USE_EXACT_ALARM` is allowed on Google Play only for alarm and calendar apps. This app is not on Play; before publishing there, drop it and ask the user for `SCHEDULE_EXACT_ALARM` instead.
- A phone that is off at that moment does not remind later. Opening the app before the train leaves still does, in its banner. So does it for a passenger who swiped the reminder away, once.
- A train that makes up a delay while the app is closed leaves earlier than the alarm assumes: it can then come less than 45 minutes before, or after the train has left. Only opening the app moves it.
- With real time and a stop with no known restart, an alarm already set stays: coming too early is better than not at all.
