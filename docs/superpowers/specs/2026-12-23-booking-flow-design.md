# Booking flow in the app, finished on dsvn.vn

Date: 2026-12-23. Status: approved by the owner. Decisions behind it: ADR-0008. Evidence: `docs/research/booking-data.md`.

## Goal

The passenger enters stations, dates, passengers and a contact **once**, in the app. dsvn.vn then opens inside the app with its fields filled. The passenger searches, picks a real seat and pays there.

**Not in scope:** selling tickets, holding seats, payment, live seat counts, a seat map drawn by the app, calling dsvn.vn's booking API.

## Flow

| | In the app's own screens | On dsvn.vn, inside the app |
|---|---|---|
| 1 | Home `SearchCard`: stations, dates, round trip, passenger counts | Search form *filled*; the passenger presses **Tìm kiếm** |
| 2 | `/results`: trains with fares, choose one per direction | The passenger solves a **captcha** if asked |
| 3 | `/booking/seats`: seat class and preferred place | The passenger taps a **real seat**; the bar shows the train and the preferred place |
| 4 | `/booking/passengers`: each passenger, and the contact | Name, type and ID of each ticket, and the buyer, *filled* |
| 5 | `/booking/review`: check, consent, "Tiếp tục trên dsvn.vn" | The passenger checks, agrees and **pays** |

### Rules
- **Results.** The official list is fuller than the app's timetable. Trains only it has are shown too, without a link to a train page. If fares cannot be loaded, the timetable rows stay and the page says "Chưa lấy được giá". Always shown with fares: the source, the time they were fetched, and "Số chỗ trống xem trên dsvn.vn". Round trip: outbound first, then return.
- **Seats.** Fixed label: "Chỗ mong muốn, chưa kiểm tra còn chỗ". No coach or seat numbers: the app does not know them.
- **Passengers.** Errors appear at the field.
- **Review.** The estimate is the sum of base fares, with "chưa gồm giảm giá, giá cuối do dsvn.vn tính". When a class has a price range, the estimate is a range.

### Passenger rules
- At most 4 passengers per booking, not counting infants (terms, II.3).
- Types: adult, child (6 to under 10), student, senior (from 60), infant (under 6, no ticket of their own).
- A child or infant must travel with an adult, student or senior.
- The app does not show discount percentages: the terms and the site's own list disagree (see the research file).

## Hand-off
- **Bar above the page:** the domain, what to do at this step, the train and preferred place, "Sao chép" and "Mở bằng trình duyệt".
- **Filling:** by page, repeated while the page changes, only into empty fields.
  - The site copies the first passenger into the buyer's fields, and clears the email and phone, whenever that passenger's name or ID changes. Passengers are therefore filled before the contact, and a buyer value equal to what the site itself copied counts as empty.
  - Choosing "Trẻ em" or "Người cao tuổi" opens the site's birth-date box, and "Sinh viên" its student box. The script sets one such type at a time, enters the birth date, and leaves the confirm button to the passenger.
- **Ticket count differs from the passenger count:** the matching part is filled and the bar says so.
- **Infants:** the bar explains how to add them on the site.
- **Bank apps:** a link that is not http(s) opens through `Linking`.
- **Web build:** copy buttons and a new tab.

## Personal data
- Kept in memory only. Never sent to the app's server, written to disk, logged or given to Bol.
- Cleared when the passenger finishes, leaves the flow, signs out or closes the app.
- The page's messages to the app carry field names and counts, never values.
- A copied value goes to the system clipboard, which other apps may read. The screen says so.
- The privacy page (vi and en) is updated in the same PR as the passenger screen.

## Fares: `GET /fares?from=HNO&to=DNA&date=2027-01-15`

Source: the JSON behind the official timetable and fare page, `https://k.vnticketonline.vn`.

| Call | Gives |
|---|---|
| `/api/GTGV/LoadDmTau?ngayDi&maGaDi&maGaDen` | Trains for a **boarding date**: `Id`, `MacTau`, `NgayXP` (service date), `NgayDi`, `GioDi`, `NgayDen`, `GioDen` |
| `/api/GTGV/LoadOneTau?tauId&maGaDi` | `BangGiaVes[]`: `LoaiCho`, `TenLoaiCho`, `GiaVe` in thousands of ₫, for that leg |

- `Id` belongs to one train, date and leg, so it is never reused for another search.
- Several `LoaiCho` codes share one `TenLoaiCho` with different prices. They are grouped by name into one class with a lowest and a highest fare.
- A train may have no fares, and a date outside the sale period gives an empty list. Neither is an error.
- The date is checked against the real calendar, not the demo clock.
- At most 2 calls to the source at a time, results kept for 6 hours, identical requests joined, only this host. `FARES=off` turns it off.

## Later
If Vietnam Railways grants access to a partner API, live seats replace the preferred seat and the WebView. The other screens do not change.
