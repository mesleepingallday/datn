# Boarding Reminder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 45 minutes before a followed run is expected to leave the passenger's boarding station, the phone reminds them once to pack and go to the station, also with the app closed.

**Architecture:** Pure helpers in `src/lib` decide what to say and when (`reminder.ts`), and how the phone's alarm is set, taken back and claimed (`reminder-alarm.ts`, with the phone behind a small interface). `state/reminders.tsx` watches each followed run and passes a due reminder to the alerts the app already has, so the banner and the tray show it like a notice.

**Tech Stack:** Expo SDK 58, expo-notifications 58.1, TanStack Query, i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-boarding-reminder-design.md`

## Global Constraints

- Lead time 45 minutes. "Late" in the text from `DELAYED_FROM_MIN` (5).
- Vietnamese copy, exact: title `{{train}} rời {{station}} lúc {{time}}`; body `Nếu đi, hãy chuẩn bị hành lý và ra ga.`; late body `Tàu chậm {{min}} phút. Nếu đi, hãy chuẩn bị hành lý và ra ga.` Say "bạn", never "quý khách"; never "vé".
- Every Vietnamese key has an English one (`test/i18n.test.ts`).
- Pure helpers in `src/lib` import no react-native. `state/notifications.ts` (web) and `notifications.native.ts` export the same names.
- No server change, no Firebase, no new dependency.
- Open PRs #13, #14 and #17 touch nearby files: add at the end of lists and files, do not restructure.
- Tests: `pnpm vitest run <files> --maxWorkers=2`, one heavy process at a time.

## Review Focus

1. **The clock jumps while the run is still being fetched** (`pnpm demo next`): the old times with the new clock must not remind. Hải Vân step 2 is exactly this case (old due time 12:54, new time 12:54, train now stopped). Task 4 browser check.
2. **The passenger opens the app from the reminder in the tray:** no second reminder for the same thing. Task 3 test.
3. **Unfollow right after Follow, or alerts switched off:** the phone stays silent, whatever order its calls finish in. Task 3 test.
4. **The phone was off, or Android was late:** opening the app before the train leaves still reminds. Task 3 test.
5. **A notice and the reminder in the same second** (Hải Vân, 13:52): both can be read. Task 4 test and browser check.

---

### Task 1: What to say, and when

**Files:**
- Create: `apps/mobile/src/lib/reminder.ts`
- Modify: `apps/mobile/src/lib/notify.ts` (`Alert`, end of file), `apps/mobile/src/lib/i18n/vi/notify.ts`, `apps/mobile/src/lib/i18n/en/notify.ts`
- Test: `apps/mobile/test/reminder.test.ts`

**Interfaces:**
- Consumes: `Follow`, `followKey` (`lib/follows`), `vnTime` (`lib/live-format`), `AlertOpts` (`lib/notify`), `RunDetailDto`, `StopEstimateDto`, `DELAYED_FROM_MIN` (`@vr/core`).
- Produces:
  - `REMIND_BEFORE_MIN = 45`, `EARLY_MS = 5_000`
  - `boardingStop(stops: readonly StopEstimateDto[], fromCode?: string): StopEstimateDto | undefined`
  - `type Reminder = { state: 'left' | 'unknown' } | { state: 'wait' | 'due'; at: number; alert: Alert }`, `at` in server ms
  - `reminderFor(follow: Follow, run: Pick<RunDetailDto, 'stops'>, opts: Pick<AlertOpts, 't' | 'now' | 'stationName'>): Reminder`
  - in `lib/notify`: `Alert.reminder?: true`, `alertTag(a: Pick<Alert, 'runKey' | 'reminder'>): string` = `runKey`, or `${runKey}|remind` for a reminder

- [ ] **Step 1: Write the failing tests** for: the boarding stop (chosen; none chosen → first; not on the run or the last stop → first); `wait` until 45 minutes and 5 seconds before, then `due`; `unknown` without an expected time; `left` when passed or when the expected time is over; on-time text; late text from 5 minutes, not at 4; English; the reminder's tag differs from the notice's; SE1 at Đà Nẵng through the Hải Vân steps gives wait, wait, unknown, unknown, wait, wait, wait, wait, due.
- [ ] **Step 2:** Run `pnpm vitest run apps/mobile/test/reminder.test.ts --maxWorkers=2`. Expected: FAIL, cannot find `../src/lib/reminder`.
- [ ] **Step 3:** Implement. i18n keys `notify.remindTitle`, `notify.remindBody`, `notify.remindLate`, after `banner`. English: `{{train}} leaves {{station}} at {{time}}`, `If you are taking it, pack up and head to the station.`, `The train is {{min}} minutes late. If you are taking it, pack up and head to the station.`
- [ ] **Step 4:** Run the file again, and `apps/mobile/test/i18n.test.ts apps/mobile/test/i18n-usage.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(mobile): work out when to remind a passenger to leave for the station`.

### Task 2: Remember that the reminder was given

**Files:**
- Modify: `apps/mobile/src/lib/follows.ts`, `apps/mobile/src/state/follows.tsx`
- Test: `apps/mobile/test/reminder.test.ts`

**Interfaces:**
- Produces: `Follow.remindedIn?: string | undefined` (the epoch, `''` without a scenario); `markReminded(list: readonly Follow[], trainCode: string, serviceDate: string, epoch: string): Follow[]`; on the provider `markReminded(trainCode: string, serviceDate: string, epoch: string): void`.

- [ ] **Step 1: Write the failing tests:** marks only that run; the mark survives `serializeFollows` → `parseFollows`, also when it is `''`; a stored value that is not a string is dropped; following the run again clears it.
- [ ] **Step 2:** Run the file. Expected: FAIL, `markReminded` is not a function.
- [ ] **Step 3:** Implement. `parseFollows` rebuilds entries field by field, so the field must be added there, after `addedAt`.
- [ ] **Step 4:** Run it with `apps/mobile/test/live.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(mobile): remember which followed runs had their reminder`.

### Task 3: The phone's own alarm

**Files:**
- Create: `apps/mobile/src/lib/reminder-alarm.ts`
- Modify: `apps/mobile/src/state/notifications.native.ts`, `apps/mobile/src/state/notifications.ts`, `apps/mobile/app.config.ts`
- Test: `apps/mobile/test/reminder-alarm.test.ts`

**Interfaces:**
- Consumes: `Alert`, `alertTag`, `alertData` (`lib/notify`).
- Produces:
  - `type Phone = { set(alert: Alert, date: Date): Promise<unknown>; cancel(tag: string): Promise<unknown>; inTray(): Promise<readonly string[]> }`
  - `createReminderAlarms(phone: Phone)` returning `set(alert: Alert, at: number, date: Date): void`, `cancel(tag: string): void`, `claim(tag: string): Promise<boolean>`, `noteOpened(tag: string): void`, `forgetOpened(): void`
  - `reminderAlarms` with `set`, `cancel` and `claim` from `state/notifications` (web: nothing to do, `claim` gives `true`)

- [ ] **Step 1: Write the failing tests** against an in-memory phone (a map of alarms and a tray list): sets the alarm; the same reminder again calls the phone once; a new time or new words move it; a cancel straight after a slow set leaves nothing; the first cancel reaches the phone even when nothing was set in this session; `claim` takes the alarm back and gives `true`; `claim` gives `false` for one in the tray or opened from it, and `true` again after `forgetOpened`; a phone that throws makes `claim` give `true`, and a failed `set` is tried again next time.
- [ ] **Step 2:** Run `pnpm vitest run apps/mobile/test/reminder-alarm.test.ts --maxWorkers=2`. Expected: FAIL, cannot find `../src/lib/reminder-alarm`.
- [ ] **Step 3:** Implement: calls run one after the other through one promise chain; the last thing set per tag is kept as `at|title|body`.
- [ ] **Step 4:** Wire the phone in `notifications.native.ts`: a `DATE` trigger on channel `train-updates`, `cancelScheduledNotificationAsync`, `getPresentedNotificationsAsync`. Create the channel when `useSystemNotifications` mounts (a closed app's alarm needs it). A tap calls `noteOpened`; an epoch change calls `forgetOpened`. Alerts post under `alertTag(alert)`.
- [ ] **Step 5:** `app.config.ts`: `android.permissions: ['android.permission.USE_EXACT_ALARM', 'android.permission.SCHEDULE_EXACT_ALARM']`. Check with `npx expo config --type introspect` in `apps/mobile`: both appear in the Android manifest.
- [ ] **Step 6:** Run the test file. Expected: PASS. Commit `feat(mobile): keep the boarding reminder as the phone's own alarm`.

### Task 4: Remind

**Files:**
- Create: `apps/mobile/src/state/reminders.tsx`
- Modify: `apps/mobile/src/lib/notify.ts`, `apps/mobile/src/state/alerts.ts`, `apps/mobile/src/components/LiveBanner.tsx`, `apps/mobile/app/_layout.tsx`
- Test: `apps/mobile/test/reminder.test.ts`

**Interfaces:**
- Consumes: everything above; `useTrainLive`, `useClock`, `useStationIndex`, `useLiveStatus`.
- Produces: `queueAlert(queue: readonly Alert[], a: Alert): Alert[]` in `lib/notify` (the first is on screen); `sendReminder(alert: Alert): void` in `state/alerts`, heard by every `useFollowedAlerts`; `<BoardingReminders />`, mounted once beside `<LiveBanner />`.

- [ ] **Step 1: Write the failing tests** for `queueAlert`: a reminder waits behind the notice on screen; a newer notice takes the place of the notice, also with a reminder waiting; a notice waits behind a reminder on screen; two runs' reminders both wait.
- [ ] **Step 2:** Run the file. Expected: FAIL, `queueAlert` is not a function.
- [ ] **Step 3:** Implement `queueAlert`, and let `LiveBanner` show the head of the queue for 8 s, then the next. Dismissing or tapping goes on to the next; an epoch change empties it.
- [ ] **Step 4:** Implement `BoardingReminders`: one watcher per follow not yet reminded in this epoch. Look again when the run, the clock, the language or the follow changes, and by a timer (`min(time left, 60 s)`). Skip while the run is being fetched or station names are missing. `wait`: set the alarm (real time only, else cancel). `due`: mark first, then `claim`, then `sendReminder`. `left`: cancel. `unknown`: leave the alarm. An unfollowed run, or alerts switched off, cancels.
- [ ] **Step 5:** Run all mobile tests, then `pnpm typecheck`. Expected: PASS.
- [ ] **Step 6: Browser check** (web app, own database and ports, closed afterwards) with the Hải Vân scenario, SE1 followed from Đà Nẵng: nothing at 12:32, 12:54, 12:56, 13:06, 13:21, 13:24 and 13:50; at 13:52 first "SE1 đã chạy lại", then "SE1 rời Đà Nẵng lúc 14:37". No repeat after a reload; it comes again after a new `start`; none when unfollowed or switched off. With real time: a run due within two minutes reminds on time.
- [ ] **Step 7:** Commit `feat(mobile): remind passengers to leave for the station 45 minutes before their train`.

### Task 5: Board where the passenger was looking

**Files:**
- Modify: `apps/mobile/src/lib/station-calls.ts`, `apps/mobile/src/components/station/DepartureGroups.tsx`
- Test: `apps/mobile/test/reminder.test.ts`

**Interfaces:**
- Produces: `CallRow.stationCode: string` (the station whose board it is); `trainLink(row: Pick<CallRow, 'trainCode' | 'stationCode' | 'terminates'>)` giving `{ pathname: '/train/[code]', params: { code, from } }`, without `from` when the train ends there.

- [ ] **Step 1: Write the failing test** for both cases of `trainLink`.
- [ ] **Step 2:** Run it. Expected: FAIL, `trainLink` is not a function.
- [ ] **Step 3:** Implement and use it in `DepartureRow`. `from` without `to` leaves the train screen as it is (`segmentIndexes` needs both).
- [ ] **Step 4:** Run it with `apps/mobile/test/station-calls.test.ts`. Expected: PASS. Commit `feat(mobile): a train opened from a station's board boards at that station`.

### Task 6: Tell people about it

**Files:**
- Modify: `apps/mobile/src/lib/i18n/{vi,en}/notify.ts`, `apps/mobile/src/state/notifications.native.ts`, `GLOSSARY.md`, `docs/adr/0003-live-status-simulated-feed.md`, `README.md`, `docs/demo/live-incident.md`
- Test: `apps/mobile/test/reminder.test.ts`

- [ ] **Step 1: Write the failing test:** the permission question names the reminder and its 45 minutes, in both languages.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** `notify.permissionBody` takes `{{min}}`: `Chúng tôi chỉ báo khi chuyến bạn theo dõi chậm, dừng, chạy lại hoặc gặp sự cố, và nhắc bạn ra ga trước {{min}} phút.` The switch in Settings covers both now: `Báo cho tôi về chuyến đang theo dõi` / `Notify me about trips I track`.
- [ ] **Step 4:** Docs: "Boarding reminder (nhắc ra ga)" in the glossary; in ADR-0003 the consequence that notifications arrive only while the app runs, and the exact-alarm permission with the Google Play note; in the README the live table and the phone checklist; in the demo script how to show it.
- [ ] **Step 5:** Run all tests, then `pnpm typecheck`. Expected: PASS. Commit `docs: the boarding reminder in the glossary, ADR-0003, the README and the demo script`.
