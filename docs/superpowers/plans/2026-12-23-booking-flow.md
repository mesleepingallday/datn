# Booking flow: enter once in the app, finish on dsvn.vn

**Goal:** the passenger enters a trip, passengers and a contact once in the app; dsvn.vn opens in a WebView with its fields filled.

**Spec:** `docs/superpowers/specs/2026-12-23-booking-flow-design.md` (binding). **Decisions:** `docs/adr/0008-booking-handoff-in-webview.md`. **Evidence:** `docs/research/booking-data.md`. **Words:** `GLOSSARY.md`.

**PRs, stacked:** 1 = documents and Task 1. 2 = Tasks 2 to 6. 3 = Task 7. The owner merges.

## Global Constraints

- The app fills fields and nothing else on dsvn.vn. It never presses Search, touches the captcha, chooses a seat, ticks the agreement, confirms a site dialog, or pays. It never calls the site's booking API (`SearchTau…`, `XinVe`, `SaveBookings`).
- Scripts run only in the main frame of `https://dsvn.vn`, checked both in the app and inside the script.
- Personal data (names, ID numbers, birth dates, email, phone) stays in React state. Never in AsyncStorage or SecureStore, a log, a route param, a URL, a query key, a request to our server, or Bol's context. Messages from the page carry field names and counts, never values.
- Fixed Vietnamese strings, verbatim: "Chỗ mong muốn, chưa kiểm tra còn chỗ" · "Chưa lấy được giá" · "Số chỗ trống xem trên dsvn.vn" · "chưa gồm giảm giá, giá cuối do dsvn.vn tính" · "Tiếp tục trên dsvn.vn".
- At most 4 passengers, infants not counted. No discount percentage is ever shown.
- Every string in both `src/lib/i18n/vi` and `en`, under the same keys. Vietnamese is plain and short. No arrows in button labels, no all-caps labels.
- UI: the kit in `src/components/ui`, design tokens only (no hex, no `dark:`), `Text` variants, touch targets of 48 dp or more, `minHeight` not `height`, an accessibility label on every control.
- Logic lives in pure functions in `src/lib` (no react-native import) with Vitest tests written first. `test/i18n*.test.ts` must stay green.
- Tests never call a live host. No new dependency beyond the ones a task names.
- Comments and commits: plain English, short, about why. End each commit message with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Before each commit: `pnpm test` and `pnpm typecheck` pass from the repo root. They are independent: run them at the same time.

---

### Task 1: Fares from the official page

**Files:** create `packages/core/src/fares.ts`, `packages/core/test/fares.test.ts`, `apps/api/src/fares/source.ts`, `apps/api/src/fares/service.ts`, `apps/api/test/fares-source.test.ts`, `apps/api/test/fares-service.test.ts`, `apps/api/test/fares-route.test.ts`, `apps/api/test/fixtures/fares/*.json`. Modify `packages/core/src/index.ts`, `apps/api/src/app.ts`, `apps/api/src/http.ts` (add 502 to `ErrorStatus`), `apps/api/src/server.ts`, `README.md`. Copy unchanged from `origin/feat/timetable-sync`: `apps/api/src/ingest/http.ts` and `apps/api/test/ingest-http.test.ts` (use `git show`; PR #15 adds the same files, so they must be byte-identical).

**`packages/core/src/fares.ts` produces:**

```ts
export type SeatPlace = { kind: 'seat' } | { kind: 'berth'; berths: 2 | 4 | 6; tier: 1 | 2 | 3 | null };
export type FareClass = { name: string; place: SeatPlace | null; minVnd: number; maxVnd: number };
export type FareTrainDto = {
  trainCode: string; serviceDate: LocalDate;
  departLocal: string; arriveLocal: string;   // 'YYYY-MM-DD HH:mm', VN wall clock
  classes: FareClass[] | null;                // null: could not be loaded. []: none published
};
export type FaresDto = { from: string; to: string; date: LocalDate; source: 'k.vnticketonline.vn'; fetchedAt: Iso; trains: FareTrainDto[] };
export function groupFares(rows: readonly { name: string; priceThousand: number }[]): FareClass[];
export function seatPlace(name: string): SeatPlace | null;
```

- `groupFares` trims names, joins rows with the same name, multiplies by 1000, ignores prices that are not positive integers, and sorts by `minVnd`, then name.
- `seatPlace`: "Tầng 1, khoang có 4 giường" → berth 4 tier 1; "Khoang có 2 giường VIP" → berth 2 tier null; "Ngồi mềm" → seat; anything else → null (the class is still shown by its name).

**`apps/api/src/fares/source.ts`:** `createFareSource(fetchText: FetchText)` with `trains(date, from, to)` and `fares(id, from)`. Host `k.vnticketonline.vn` only. Parameters through `URLSearchParams`. Bodies parsed with zod, unknown keys ignored; `BangGiaVes` may be null. Dates come as `2027-01-15T00:00:00`, times as `06:00`.

**`apps/api/src/fares/service.ts`:** `createFaresService({ source, now })` with `fares(from, to, date): Promise<FaresDto>`.
- `now` is real time, never the demo clock. A date before today (VN) or more than 180 days ahead answers with no trains and does not call the source.
- At most 2 source calls at a time across all requests. More than 60 waiting calls: reject with `FARES_BUSY`.
- Results are kept 6 hours; when any train has `classes: null`, 5 minutes. Failures are not kept. At most 200 results, oldest dropped. Identical requests in flight share one promise.
- One train's fares failing gives `classes: null` for that train. The train list failing rejects.

**Route `GET /fares?from&to&date`:** station codes upper-cased and checked against the database (404 `STATION_NOT_FOUND`), `date` required and valid (400 `INVALID_QUERY`), equal stations 400 `SAME_STATION`. Service off: 503 `FARES_OFF`. Busy: 503 `FARES_BUSY`. Source failure: 502 `FARES_UNAVAILABLE`, with the reason logged and not sent. `createApp` takes `fares?: FaresService | null` (default null = off). `server.ts` creates it unless `FARES=off`, and logs one line either way.

**Fixtures:** saved answers are in the folder named in your dispatch. Copy the smallest set that covers: a normal list, a boarding date that differs from the service date (HUE→SGO), a class with several codes, a train with no fares, an empty list.

**README:** a short section: what `/fares` does, its source, `FARES=off`.

---

### Task 2: The autofill script

**Files:** create `apps/mobile/src/lib/dsvn-autofill.ts`, `apps/mobile/test/dsvn-autofill.test.ts`, `apps/mobile/test/fixtures/dsvn-pages.ts` (small hand-written HTML that mirrors the structure below; do not commit the site's own files). Add `jsdom` and `@types/jsdom` as dev dependencies of `@vr/mobile`.

**Produces:**

```ts
export type AutofillPassenger = { name: string; type: 'adult' | 'child' | 'student' | 'senior'; idNumber: string | null; birthDate: LocalDate | null };
export type AutofillData = {
  trip: { from: string; to: string; date: LocalDate; returnDate: LocalDate | null };  // station names in Vietnamese
  passengers: AutofillPassenger[];
  contact: { name: string; idNumber: string; email: string; phone: string };
};
export type DsvnPage = 'search' | 'results' | 'passengers' | 'other';
export type AutofillReport = { page: DsvnPage; filled: string[]; missing: string[]; tickets: number; waiting: 'birthDate' | 'student' | null };
export function isDsvnUrl(url: string): boolean;     // exactly https, host dsvn.vn, default port, no user info
export function dsvnPage(url: string): DsvnPage;     // by hash: '' or '#/' search, '#/timkiem/ketqua' results, '#/thanhtoan/giove…' passengers
export function autofillScript(data: AutofillData): string;
export function parseReport(raw: string): AutofillReport | null;   // strict: unknown shapes and field names give null
```

Field names, the only strings a report may carry: `from`, `to`, `roundTrip`, `date`, `returnDate`, `passenger.N.name`, `passenger.N.type`, `passenger.N.id`, `passenger.N.birthDate` (N from 1), `contact.name`, `contact.idNumber`, `contact.email`, `contact.emailConfirm`, `contact.phone`.

**The script**
- One self-contained ES5-compatible function plus its data as JSON. Escape `<`, U+2028 and U+2029 in the JSON, so that no value can end the script. It returns `true` at the end (iOS needs a value).
- First line of work: stop unless `window.top === window` and the location passes the same test as `isDsvnUrl`. Check again on every tick.
- Data stays in the closure. A second injection stops the first one's timer, and keeps what is known about touched and filled fields.
- It works on a 500 ms timer, because the site renders late and changes page without loading. It posts a report through `window.ReactNativeWebView.postMessage` only when the report changes.
- Setting a value: native value setter, then bubbling `input` and `change`. A select: `selectedIndex`, then `change`.
- **Touched:** capture-phase `input` and `change` listeners remember elements with a trusted event. A touched element is never written again.
- Only visible elements count (`getClientRects().length > 0`), since the site keeps hidden copies. A disabled field is skipped and is not `missing`.

**Search page**, each field once per page load: `#gaDi`, `#gaDen`, radio `input[name=oneWay]` (value `1` = round trip, `0` = one way), `[ng-model="searchData.ngayDi"]`, `[ng-model="searchData.ngayVe"]` (dates as `dd/MM/yyyy`). After a station name is typed, if a suggestion `ul.dropdown-menu li a` has exactly that text, click it ("Vinh" also matches Vĩnh Thủy and Vĩnh Yên). Clicking that suggestion and the radio are the only clicks in the script.

**Passenger page**
- Rows are `[ng-repeat="ve in ves.khuHoi"]` (only rows that contain a name field: every other one is empty), `[ng-repeat="ve in ves.chieuDi"]`, `[ng-repeat="ve in ves.chieuVe"]`. Row *i* of each group is passenger *i*. `tickets` is the largest group's row count.
- In a row: `[ng-model="ve.hanhKhach.hoTen"]`, `select[ng-model="ve.hanhKhach.loaiKhach"]`, `[ng-model="ve.hanhKhach.soCMND"]`.
- Type: the first option whose trimmed text is "Người lớn", "Trẻ em", "Sinh viên" or "Người cao tuổi". Set once per select, and only when it differs. No such option: `missing`.
- "Trẻ em" and "Người cao tuổi" open `#childVerifyPopover`, "Sinh viên" opens `#doanVienVerifyPopover`. Set adults first, then one such type at a time, and only while neither box is visible. While one is visible, `waiting` names it. In the birth-date box, set `select[ng-model="date"]`, `"month"` and `"year"` by option text, once each time it opens. Never press its buttons.
- A child's ID field is disabled by the site. Fill the ID after the type.
- **Contact last:** `fullName`, `identity`, `email`, `emailConfirm`, `phoneNumber` (by `name`), only once every row's name and ID are done or missing. When the first passenger's name or ID changes, the site copies both to the buyer and clears the email and phone. So an untouched buyer field is written when it is empty, or when its value equals the first passenger's name or ID on the page.
- Any other field with text in it is left alone.

**Tests** (jsdom with `runScripts: 'outside-only'`, stub `getClientRects`, fake timers or a direct tick): both pages; round trip and one way; "Vinh"; names with `'`, `"`, `</script>`, U+2028 and Vietnamese marks; wrong scheme, wrong host, `https://dsvn.vn.evil.com`, `https://dsvn.vn@evil.com`, an iframe; a field with text is left alone; a touched field stays empty; the buyer copy rule; more and fewer tickets than passengers; two children one after the other; no value in any report; a second injection; and that the script contains no click other than the two allowed.

---

### Task 3: WebView component and trial screen

**Files:** create `apps/mobile/src/components/booking/DsvnWebView.native.tsx`, `DsvnWebView.web.tsx`, `DsvnWebView.d.ts`, `DsvnWebView.types.ts` (same pattern as `NetworkMap`), `apps/mobile/src/lib/dsvn-nav.ts`, `apps/mobile/test/dsvn-nav.test.ts`, `apps/mobile/app/dev/dsvn.tsx`. Modify `apps/mobile/package.json`, `pnpm-lock.yaml`, `apps/mobile/app/_layout.tsx`, `src/lib/chat-fab.ts` (and its test) so that Bol's button is hidden on `/dev/dsvn` and on every `/booking/*` route.

- Install with `npx expo install react-native-webview expo-clipboard` in `apps/mobile`. Read the docs of the installed versions first.
- `DsvnWebViewProps = { data: AutofillData; onReport(r: AutofillReport): void; onPage(p: DsvnPage, host: string): void; onError(): void; className?: string }` and a ref with `reload()` and `goBack(): boolean`.
- `navDecision(url: string): 'load' | 'external' | 'block'` in `dsvn-nav.ts`: http(s) → load (payment gateways are on other hosts; plain http only → block), `about:blank` and `about:srcdoc` → load, `tel:`, `mailto:`, `intent:` and other app schemes → external, `javascript:`, `file:`, `data:`, `content:`, `blob:` → block. For `intent:` the app opens only what `Linking` accepts, and shows an error text if it fails.
- Inject with the ref's `injectJavaScript` after each load and each navigation change, only when `isDsvnUrl(url)`. Never through a prop that also runs in frames. Accept a message only when its page URL passes `isDsvnUrl` and `parseReport` accepts it.
- No file access, no mixed content, cookies on (the site's session needs them), no zoom change, `setSupportMultipleWindows` handled so that a new window opens in the same view. No `console` output of data. `incognito` off.
- On unmount the script is stopped with a last injection.
- The web version renders a short note that filling works in the phone app only.
- **Trial screen `/dev/dsvn`** (dev builds only: `__DEV__`, otherwise redirect home): fields for trip, one or two passengers and contact, kept in state; a button that opens the WebView full screen under a bar showing the host, the page, and the last report (field names). Reached from Settings in dev builds. It is deleted in Task 7.

---

### Task 4: Booking state

**Files:** create `apps/mobile/src/lib/booking-draft.ts`, `apps/mobile/src/lib/passenger-form.ts`, `apps/mobile/src/lib/fares-join.ts`, `apps/mobile/src/state/booking.tsx`, and tests `booking-draft.test.ts`, `passenger-form.test.ts`, `fares-join.test.ts`. Modify `src/lib/api.ts` (`fares()`), `src/state/queries.ts` (`useFares`), `src/lib/search-draft.ts` and `src/state/search-draft.tsx` (`returnDate: LocalDate | null`, `counts`), `app/_layout.tsx` (provider inside `AuthProvider`), their tests.

```ts
export type PassengerType = 'adult' | 'child' | 'student' | 'senior' | 'infant';
export type PassengerCounts = Record<PassengerType, number>;             // default: adult 1
export function countsProblem(c: PassengerCounts): 'none' | 'tooMany' | 'needsAdult' | null;  // max 4 without infants; child or infant needs an adult, student or senior
export type Leg = { from: string; to: string; date: LocalDate; trainCode: string; serviceDate: LocalDate; departLocal: string; arriveLocal: string; classes: FareClass[] | null };
export type SeatWish = { className: string | null; position: 'any' | 'window' | 'aisle' };
export type Passenger = { type: PassengerType; name: string; idNumber: string; birthDate: string /* as typed, dd/MM/yyyy */ };
export type BookingDraft = {
  trip: { from: string; to: string; date: LocalDate; returnDate: LocalDate | null; counts: PassengerCounts } | null;
  out: Leg | null; back: Leg | null; outWish: SeatWish; backWish: SeatWish;
  passengers: Passenger[]; contact: { name: string; idNumber: string; email: string; phone: string };
};
```

- Reducer actions: `start` (a changed trip clears the legs and wishes; passengers are kept when the counts are the same, otherwise resized by type), `chooseLeg` (`out` or `back`; a new train clears that wish), `setWish`, `setPassenger`, `setContact`, `clear`.
- `estimate(draft): { min: number; max: number } | null`: sum over legs of the wished class × passengers without infants; null when any part is unknown.
- `toAutofill(draft, nameViOf): AutofillData | null`: infants left out; birth dates to `YYYY-MM-DD`; phone and email cleaned.
- `passenger-form.ts`: `passengerErrors(p, travelDate)` and `contactErrors(c)` return error keys per field. Name: at least two words. ID: 6 to 19 letters or digits; required for adult, student, senior; not asked for child or infant. Birth date required for child, senior and infant, must exist, and must fit the type on the travel date (infant under 6, child 6 to under 10, senior 60 or over). Email with `isEmail`, phone with `normalizeVnPhone`. Contact ID follows the same rule as a passenger's.
- `fares-join.ts`: `joinFares(journeys, faresDto | undefined): ResultRow[]`, matched on train code and service date. A row is `{ journey: JourneyDto | null; fare: FareTrainDto | null; trainCode; serviceDate; departLocal; arriveLocal; durationMin; fromVnd: number | null }`. Trains only the official list has get `journey: null`. When both exist, the official times are shown. `sortRows(rows, 'time' | 'price')`; rows without a fare go last by price.
- `BookingProvider` holds the reducer in memory and clears it on sign-out. `useFares` has a 25 s timeout, `retry: false`, `staleTime` 10 minutes, and no placeholder from another date.

---

### Task 5: Search and results

**Files:** modify `src/components/home/SearchCard.tsx`, `app/results.tsx`, `src/components/results/JourneyRow.tsx`, i18n `search` and `results`; create `src/components/home/PassengerPicker.tsx`, `src/components/results/FareNote.tsx`, `src/components/results/SortToggle.tsx`; format money in `src/lib/format.ts` (`formatVnd(626000)` → `626.000 ₫`, no `Intl`).

- SearchCard: a one-way / round-trip `Segmented`, a return-date row with a `WeekStrip` starting at the outbound date (a later outbound date pushes the return date), and a passengers row that opens a sheet with a stepper per type and the age ranges. `countsProblem` shows under the card, like the station problems. Submitting starts the booking draft.
- Results: rows from `joinFares`. Each shows "từ 626.000 ₫", or nothing when none is published, and a "Chọn" button; the card itself still opens the train page. A row with `journey: null` has no train page and no card press. Sort by time or price.
- Fare note once above the list: source, fetch time, "Số chỗ trống xem trên dsvn.vn"; or "Chưa lấy được giá" with a retry when the request failed or `FARES_OFF`. The timetable never waits for fares.
- Round trip: "Chọn" on the outbound pushes `/results` for the return trip (`leg=back` param, stations swapped, return date), with the chosen outbound on top. After the last leg, go to `/booking/seats`.
- Opened without a booking draft (a deep link, a recent search), "Chọn" starts a draft for one adult, one way.

---

### Task 6: Seats, passengers, review

**Files:** create `app/booking/_layout.tsx`, `app/booking/seats.tsx`, `app/booking/passengers.tsx`, `app/booking/review.tsx`, components in `src/components/booking/`, i18n `booking` (vi, en). Modify `src/components/train/BookingSheet.tsx`, `src/lib/booking.ts`, `app/train/[code].tsx`, `app/privacy.tsx`, i18n `auth.privacy`, `README.md`.

- Seats, once per leg: classes grouped by compartment (2, 4, 6 berths, seats, other), tiers within; each with its fare or range. Seats also offer window, aisle or any. The fixed label is always visible. "Không chọn trước" is allowed. Fares unknown: say so and allow going on.
- Passengers: one card per passenger by type, then the contact, with "Dùng thông tin hành khách 1". Errors show at the field on submit, and focus goes to the first one. Keyboard types and autocomplete hints fit each field; the keyboard never covers the field in use.
- Review: trip, seats, passengers (ID numbers shown as `•••• 1234`), contact, estimate with its fixed sentence, a consent tick that says what happens to the data, then "Tiếp tục trên dsvn.vn" to `/booking/handoff`. When the date is before the real today (the demo clock can be in the past), the button is disabled and the reason is shown.
- A screen opened without what it needs goes back to the step that provides it. Leaving the flow (back past seats) clears passengers and contact.
- Until Task 7 lands, `/booking/handoff` is a copy screen: every value with a copy button (`expo-clipboard`), a note that other apps can read the clipboard, and "Mở dsvn.vn". It stays as the web version and the fallback.
- `BookingSheet` on the train page starts the flow for that train and segment. Without a service date it goes to the search.
- Privacy page: a section on booking details, matching "Personal data" in the spec.

---

### Task 7: Hand-off in the WebView

Starts after the owner's phone test. **Files:** create `app/booking/handoff.native.tsx` beside the copy screen, `src/lib/handoff-steps.ts` with tests; delete `app/dev/dsvn.tsx` and its Settings row; i18n; README checklist.

- `handoffHint(page, report, draft)` gives the bar's text for each page: search, results (the train and the preferred place), passengers (filled, ticket count differs, waiting for the birth-date or student box, infants to add by hand), and other hosts (payment).
- Bar: domain with a lock, the hint, the chosen train and place, "Sao chép" (a sheet with the copy list, missing fields first) and "Mở bằng trình duyệt".
- Android back goes back in the page first, then asks before leaving. Leaving says that a held seat is released by dsvn.vn after its countdown. "Xong" clears the draft and goes home.
- No network, or a load error: a retry and the browser option.
