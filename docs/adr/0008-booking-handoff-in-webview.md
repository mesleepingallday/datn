# 8. Enter details once in the app, then finish on dsvn.vn in a WebView with the forms filled

Date: 2026-12-23

## Status

Accepted by the owner, who accepts the risk in the terms described below. Conditional on the phone test in "Gate".

## Context

"Đặt vé" opens the dsvn.vn home page and the passenger starts again from nothing (pain points K01, E02). The owner wants every step that can be done in the app to be done there, and nothing typed twice.

- **No API.** No public API with live seats or booking was found, from Vietnam Railways or from Baolau, 12Go or Vexere.
- **Filling works.** On the live page, stations, round trip and both dates reached the form's own data. The passenger page has plain fields for each ticket and for the buyer.
- **The site keeps some steps for a person.** The search button is drawn on a canvas at one of three random places, the search can ask for a captcha, and choosing a seat holds a real one.
- **The terms are unclear on this.** Section I.5 does not allow "nhúng" (embedding) any element of the site in another page; it names internet service providers, so whether it covers a WebView is open to reading. Section I.7 does not allow its content to be shown elsewhere without approval, which may cover fares.
- **Fares have a separate source.** The official fare page, `k.vnticketonline.vn`, reads them from a JSON API that needs no sign-in.

## Decision

1. **dsvn.vn opens in a WebView inside the app,** as the unmodified site under a bar that names the domain. On the web build, where a WebView is not possible, the app offers copy buttons and opens a tab.
2. **The app fills fields and nothing else.** It never presses Search, solves a captcha, chooses a seat, ticks the agreement or pays, and it never calls the site's booking API.
3. **It fills only what is empty,** and never overwrites what the passenger changed on the page.
4. **Scripts run only in the main frame of `https://dsvn.vn`.** The page reports field names, never values.
5. **Preferred seat, not live seats.** The app always says that availability has not been checked.
6. **Official fares, as reference.** The server reads them from `k.vnticketonline.vn` and shows the source and the fetch time. `FARES=off` turns this off.
7. **Personal data stays on the phone,** in memory only.

## Gate

A WebView may fail the site's captcha or seat selection. Before the hand-off screen is built, the owner tries search, captcha, one seat and the filled fields on a phone, then releases the seat without paying. If captcha or seats fail, the hand-off falls back to the system browser with copy buttons.

## Considered options

- **Copy buttons and the system browser only.** The safest reading of the terms, but the passenger still pastes up to 20 values. Kept as the fallback.
- **Draw the live seat map in the app.** Rejected without permission from Vietnam Railways. It means imitating the site's own client and undoing the scrambling of its data.
- **The server calls dsvn.vn's booking API.** Rejected for the same reason; a mistake would also hold a real seat, and ID numbers would pass through our server.
- **Baolau's affiliate widget.** Possible later. The passenger would buy from Baolau, not from Vietnam Railways.

## Consequences

- A change to dsvn.vn's pages can break filling. All selectors live in one file, and a field that could not be filled gets a copy button.
- The app needs `react-native-webview` and `expo-clipboard`, and so a new EAS build.
- A letter asking Vietnam Railways for permission is drafted in `docs/letters/`. If they refuse, both the WebView filling and the fares are removed.
- The fare API is undocumented and can change or close without notice. The timetable then still works, without fares.
