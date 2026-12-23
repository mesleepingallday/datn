# Booking data research: dsvn.vn, k.vnticketonline.vn and resellers

First checked 2026-12-21, corrected 2026-12-23. The first version said that no fare or seat endpoints exist. That was wrong: it relied on static page fetches, and both sites load their data with scripts.

**Method:** public pages, scripts and terms were read. One search form was filled on the live site and not submitted. In two further browser visits a click on the search button did not register, so no search was sent. One direct search call was made without a token. No seat was held and no personal data was sent.

## Summary

| Item | Answer | Basis |
|---|---|---|
| Trains by date | **Yes**, no sign-in | `k.vnticketonline.vn/api/GTGV/LoadDmTau` |
| Fares by seat class | **Yes**, no sign-in | `k.vnticketonline.vn/api/GTGV/LoadOneTau` |
| Live seats and seat map | Only inside dsvn.vn, protected | Its script calls `GetChosByToaXeId`; not called by us |
| Holding a seat, passenger details | Only inside dsvn.vn, protected | `XinVe`, `SaveBookings`; not called by us |
| Prefill through a URL | **Not found** | No search parameters are read from the URL |
| Public partner API | **Not found** | See "Resellers" |

## k.vnticketonline.vn

The site's script calls three train endpoints: `LoadDmGa` (stations), `LoadDmTau` and `LoadOneTau`. Observed on 2026-12-23:

- `ngayDi` is the boarding date. Huế to Sài Gòn on 2027-01-15 returns SE3 with `NgayXP` 2027-01-14.
- Fares depend on the leg: SE7 starts at 736 (thousand ₫) to Đà Nẵng and 671 to Huế.
- A train can have no fares (SP15 to Lào Cai).
- A past date, a date in June 2027 and an unknown station all return `[]` with status 200.
- The list includes trains the app's timetable lacks, such as SE11, SE19, SE22, SE23, TN5 and SNT2.
- Station codes match the app's.

The page says fares include insurance and may change. No terms were found for this host; dsvn.vn's menu links to it.

## dsvn.vn

- A direct call to `SearchTauByGaDiGaDenNgayXP` without a token answers 401.
- From its script: requests carry a token or a browser fingerprint, the main payloads are scrambled, and a 401 opens a reCAPTCHA. We did not see the captcha ourselves.
- The search button is drawn on a canvas at one of three random places.
- `XinVe` holds a real seat, with a countdown.

### Terms of use (`/app/ruleDocs/usageRule.html`)

| Section | Says |
|---|---|
| I.5 | No internet service provider may embed ("nhúng") any element of the site in another page, or use techniques that change its default display |
| I.7 | Personal, non-commercial use only; content may not be copied, displayed or published without approval |
| II.2a | Online purchase is for personal, non-commercial use |
| II.3 | At most 4 passengers per booking, infants not counted. Under 6 free; 6 to under 10, 50% off; from 60, 20% off; students 10% off. Under 10 must travel with an adult |
| II.7 | No false holds and no false information |

## Resellers

- **Baolau:** has an [affiliate programme](https://www.baolau.com/en/affiliate/) with an embeddable search and booking widget. No API is mentioned.
- **12Go:** covers Vietnam trains and has affiliate, agent and operator portals. Its [Vietnam trains page](https://12go.asia/en/trains-in-vietnam) says staff complete the bookings. The portals were not opened.
- **Vexere:** [says it is connected directly](https://blog.vexere.com/en/where-to-book-vietnam-train-tickets/) to Vietnam Railways with live seat maps. No API for third parties was found.
- **VNeID:** [sells train tickets](https://www.sggp.org.vn/duong-sat-trien-khai-ban-ve-tau-qua-vneid-tu-ngay-9-11-post880815.html), so partner connections exist, but no public application process was found.

### Passenger page

Read from the site's public templates and script (`app/payment/ticketCart*.html`), not filled on the live site.

- Each ticket has a name (`ve.hanhKhach.hoTen`), a type (`ve.hanhKhach.loaiKhach`, a select) and an ID (`ve.hanhKhach.soCMND`, at most 19 characters, disabled for children). Tickets are grouped as `ves.khuHoi`, `ves.chieuDi` and `ves.chieuVe`. In `khuHoi`, one row holds both directions and the site copies the outbound passenger to the return.
- The buyer has `fullName`, `identity`, `email`, `emailConfirm` and `phoneNumber`. When the first adult's name or ID changes, the site copies both to the buyer and clears the buyer's email and phone.
- "Trẻ em" and "Người cao tuổi" open a box asking for the birth date. "Sinh viên" opens another one.
- `GetAllPhuongThuc` lists the types with the share of the fare paid: Người lớn 100, Trẻ em 75, Sinh viên 90, Người cao tuổi 85, Đoàn viên công đoàn 95; for foreigners Người lớn 100, Trẻ em 100. The terms (II.3) give 50% off for children and 20% off for seniors instead, so the app shows neither.
- All 38 stations in the app's data have the same code and the same Vietnamese name in the site's station list.

## Not checked

The passenger fields on the live site, the captcha and payment pages, whether any of these work in a WebView, and the terms of `k.vnticketonline.vn`.
