# Complete redesign: "Tra cứu thông tin Đường sắt Việt Nam" with Bol

## Context
The beta works, but it looks unfinished:
- Two styling systems are mixed. Only the chat uses the new tokens; six screens still use the old blue StyleSheet look and the system font.
- There is no onboarding. The language silently defaults to Vietnamese, so overseas guests land in Vietnamese.
- On web the layout stretches edge to edge, with no breakpoints.
- The icon and splash are still the Expo template defaults.

The user wants a complete UI/UX redesign of the Android app and the web version: Apple-clean, friendly, and aimed at travellers, teens, college students and overseas guests. It centres on a mascot inspired by HUST's light-pink parabola-gate mascot (Parabol-chan). Rule: everything on screen must have a purpose. The work happens on a new branch.

**User decisions (2026-12-11):**
- The app opens on a new **Home** with search and an "Ask" entry.
- **Light and dark** themes follow the system, with a manual override.
- The app name takes the form "Tra cứu thông tin Đường sắt Việt Nam".
- The mascot is called **Bol**.

**Calls I made (open to correction):**
- English name: "Vietnam Railway Info".
- Launcher label under the icon: "Tra cứu Đường sắt".
- The palette and type below.
- Settings moves out of the tab bar into the Home header, which leaves room for M4's Trips tab.
- No new native modules. This avoids extra dev builds; one rebuild at the end covers the icon, splash and name.

**Constraints:**
- The data has no fares or seats, so booking is an external link to dsvn.vn.
- Arrivals at intermediate stops are mostly unpublished. Estimates are marked `~`, and a missing arrival shows `—`.
- Chat logic must not change (useChat, splitTrainCodes, scroll, compact, onNavigate).
- Every string goes in vi.ts and en.ts.
- Touch targets are at least 48dp. The phone runs font_scale 1.3.
- The repo is public, so HUST's reference art is never committed.

**Approach:** restyle in place. Keep all data hooks, API, state and chat logic. Replace the presentation layer with one token-driven NativeWind system and a small component kit, then rebuild each screen on it.
- Rewriting the app from scratch was rejected: it risks the working data flows for no visual gain.
- Running a new UI behind a flag was rejected: it doubles the code paths for a solo thesis.

---

## 1. Visual system

### Colour: "lotus on leaf"
Pink is Bol and the brand, and is used for fills only, never as text on white. Green is the railway's "go" signal and the lotus leaf: every interactive control and *your* trip segment. Everything else is neutral. Errors always carry an icon and text, never colour alone.

| Token | Light | Dark | Role |
|---|---|---|---|
| `canvas` | `#F3F5F4` | `#000000` | screen background |
| `surface` | `#FFFFFF` | `#141A18` | cards, sheets, rows |
| `surface-2` | `#E9EEEC` | `#1E2623` | inset fills, chips, skeletons |
| `hairline` | `#DCE2DF` | `#2A3430` | separators, idle track |
| `ink` | `#14201C` | `#F1F5F3` | primary text |
| `ink-2` | `#56635E` | `#A6B2AD` | secondary text (6.3:1 on white) |
| `ink-3` | `#8A9590` | `#6E7A75` | placeholders, disabled, large text only |
| `go` | `#0B6B50` | `#5BD3A4` | buttons, links, active tab, your segment (6.5:1 with white) |
| `on-go` | `#FFFFFF` | `#03140E` | text on `go` |
| `go-soft` | `#DDF0E8` | `#12352A` | selected chip, "Fastest" tag, segment wash |
| `bol` | `#F4B9CB`* | `#F4B9CB`* | Bol, brand fields, train-code stubs (ink text, 10:1) |
| `bol-soft` | `#FCE8EE` | `#3A2530` | onboarding field, assistant empty wash |
| `danger` | `#C0362C` | `#FF8A80` | errors (with icon) |

\* Sample the final Bol art and adjust `bol` to match it exactly.

All tokens live in one TS module, `src/theme/tokens.ts`, as light and dark dictionaries. That one source feeds:
- CSS variables via NativeWind `vars()`;
- non-className consumers (MapLibre style, leaflet, StatusBar, inline `style`);
- the tailwind colours (`rgb(var(--…) / <alpha-value>)`).

### Type
**Be Vietnam Pro**, one family. It was designed by Vietnamese type designers for Vietnamese diacritics, and it's used the way Apple uses SF: weight and size carry the hierarchy.

| Role | Size/line | Weight |
|---|---|---|
| Large title | 34/41, tracking −0.4 | 700 |
| Title | 22/28 | 600 |
| Headline | 17/22 | 600 |
| Body | 16/24 | 400 |
| Callout | 15/20 | 500 |
| Footnote | 13/18 | 400 |
| Caption | 12/16 | 500 |
| Time XL (results) | 28/32, tabular | 700 |
| Time (timeline) | 17/22, tabular | 600 |

**Banned:** all-caps labels, eyebrow labels, monospace, `·`-joined meta strings (use layout instead), `→` appended to buttons. Arrows appear only between stations, where they carry meaning.

### Shape, space, depth
- **Radius by hierarchy:** sheet 28, card 20, control 14, chip/pill full.
- **Space:** 4-pt grid (4/8/12/16/20/24/32/40/56). Screen padding 20.
- **Depth:** mostly flat. Surfaces sit on the canvas, separated by hairlines. Only floating things get a shadow: the floating action button (FAB), sheets and the chat window.
- **Alignment:** content is left-aligned. Only onboarding and empty states are centred.

### Motion
One orchestrated moment: **through the gate**, played once at the end of onboarding (see §3). Every other motion answers a user action:
- Swap: the icon turns 180° and the names cross over.
- Sheets slide up.
- Collapsed stops expand.
- A dot travels along a line while Bol is working.

Everything respects `useReduceMotion`, which falls back to crossfades or instant changes.

### Voice
- Bol speaks in the first person, using "mình / bạn" in Vietnamese and "I / you" in English, but only in the assistant and onboarding.
- The rest of the UI is neutral, plain and in sentence case.
- Errors say what happened and what to do, without apologising.
- An action keeps the same verb all the way through: "Tìm tàu" → results; "Đặt vé trên dsvn.vn" → "Mở dsvn.vn".

## 2. The three signature elements (and nothing else decorative)
1. **Bol**, the light-pink parabola-gate mascot in a small green conductor's cap. Bol appears only:
   - in onboarding;
   - on the Home greeting (small);
   - in the assistant (avatar and empty state);
   - in empty and error states;
   - on the booking hand-off sheet;
   - on the icon and splash.

   Bol never appears on dense data screens.
2. **The parabola arch.** The quadratic Bézier curve *is* a parabola, which suits a HUST app. One `ArchShape` (react-native-svg) is used in exactly three places: the onboarding frame (which also drives the gate reveal), the FAB silhouette, and the Bol tab icon.
3. **The line.** One visual grammar for every trip, drawn as a segment of the 1,726 km Hà Nội–Sài Gòn railway:
   - `RouteLine`: horizontal, in result rows: `19:20 ●──12h25──● 07:45`.
   - `Timeline`: vertical, on train detail. Your segment is a thick `go` rail, the rest a thin hairline. Day dividers replace "+1" badges.
   - `LineDiagram`: vertical, the full network ordered by km. Used in the station picker and the Map tab's "Line" view.
   - `LocatorBar`: horizontal, on station detail. A dot marks where the station sits between Hà Nội and Sài Gòn.

## 3. Information architecture and screens
**Routes (expo-router):**
- Tabs: `(tabs)/index` Home, `(tabs)/assistant` Bol, `(tabs)/map`. Trips joins in M4.
- Stack: `results`, `train/[code]`, `station/[code]`, `settings/index`, `settings/server`.
- Removed: `(tabs)/search` and `(tabs)/settings`.
- Onboarding is a root overlay, not a route. Home mounts underneath it, so the reveal is real and there is no redirect flash. The flag `vr.onboarded` is stored in AsyncStorage, and Settings can replay onboarding.
- Station screen: "Depart from here" and "Arrive here" navigate to Home and prefill the search. This uses the same side/station/k params pattern as today.
- FAB: hidden on Home and on the Assistant tab, shown everywhere else.

**Onboarding.** One screen with two steps. The arch frame stays in place while the content below it changes.
```
┌──────────────────────────┐   step 1                      step 2
│      ╭──────────╮        │   Tra cứu thông tin            Chào bạn, mình là Bol
│     ╱  scene in  ╲       │   Đường sắt Việt Nam           ◦ Hỏi bằng lời của bạn
│    │  the arch    │ Bol  │   Giờ tàu Bắc–Nam, tra là có   ◦ Giờ tàu từ lịch chính thức (~ = ước tính)
│    │  (day/night) │ wave │   [Tiếng Việt] [English]       ◦ Đặt vé trên dsvn.vn
│    └──────────────┘      │   (preselected from locale)
│  ( Tiếp tục )            │                                ( Bắt đầu ) → arch expands, Home revealed
└──────────────────────────┘
```
- The language is preselected from `Intl.DateTimeFormat().resolvedOptions().locale`: vi → Vietnamese, anything else → English.
- Bol changes from the wave pose to the present pose between steps (crossfade).
- The frame shows the night scene in dark mode.
- On wide web: the arch is on the left and the content on the right.

**Home.** One column on phones. On wide web, two columns: search and ask on the left, Recent/Popular on the right.
```
Hôm nay đi đâu?                       ⚙  ← large title + Settings button (no greeting line: Bol lives in the Ask pill)
┌──────────────────────────────────┐
│ Từ    Hà Nội                      │
│ ──────────────────────────── (⇅) │  ← swap: 48dp circle on the divider
│ Đến   Đà Nẵng                     │
│ ──────────────────────────────── │
│ Ngày đi  Mai, Thứ Sáu 12/12       │  → expands inline into a 14-day week strip
│ [          Tìm tàu             ]  │
└──────────────────────────────────┘
((Bol) Hỏi Bol: tàu đêm nào đi Huế mai?…) ← opens Assistant tab, composer focused
Gần đây      Hà Nội ●────● Đà Nẵng      (max 3, deduped; tap = fill and search)
             (no recents → "Tuyến phổ biến": HNO→HUE, HNO→DNA, DNA→NTR, SGO→NTR)
```
- Station picker: a full-height sheet.
  - Empty query: Recent, then Major stations (HNO, VIN, HUE, DNA, NTR, SGO), then the full `LineDiagram` ordered north→south with km. This teaches visitors the geography.
  - Typed query: uses `/stations?q=`, which is already accent-insensitive, so "Hue" and "Da Nang" work.

**Results**
```
Hà Nội → Đà Nẵng                     ← title
[T5 11] [T6 12] [T7 13] [CN 14] …    ← change day without going back
6 chuyến
┌──────────────────────────────────┐
│ (SE3)                ☾ Tàu đêm   │
│ 19:20 ●────── 12h 25 ──────● ~07:45 │
│ Hà Nội                 Đà Nẵng +1 │
│ 9 ga dừng   791 km               │
└──────────────────────────────────┘
~ Giờ đến ước tính: ga đến chỉ công bố giờ đi.
```
- Tags are derived from the data. **Fastest** (`go-soft`) is the minimum `durationMin`. **Overnight** (moon icon) means the arrival date is after the departure date.
- Loading shows skeleton rows. Empty: Bol with binoculars, "No trains on this day" and the date strip. Error: Bol oops, with the cause and a Retry button.
- The accessibility label reads the whole row in full sentences.

**Train detail**
- Hero: the code stub and name, your segment ("Hà Nội 19:20 → Đà Nẵng ~07:45, 12h 25m, 791 km"), and a **Đặt vé trên dsvn.vn** button.
- The button opens a hand-off sheet: Bol holding a ticket, "You'll finish booking on the official site: choose Hà Nội → Đà Nẵng, 12/12, SE3", with **Mở dsvn.vn** (via `Linking`) and **Để sau**.
- `Timeline`:
  - Day-divider rows ("Thứ Bảy, 13/12") appear whenever `dayOffset` increases.
  - Stops outside your segment collapse into "6 ga trước" / "4 ga sau" rows that expand.
  - Times use `~` for estimates and `—` for none, with a one-line legend.
  - Tapping a stop opens the station.

**Station detail**
- Large title (the station name), province and code.
- `LocatorBar` (km 0 Hà Nội ●──○── Sài Gòn km 1726).
- [Đi từ ga này] [Đến ga này] (prefill Home) and a "Xem trên bản đồ" text button.
- Departures grouped by **Hướng Sài Gòn / Hướng Hà Nội**, using station km of the origin vs the terminus. Each row shows the time (tabular), the code stub and "→ terminus".
- Facilities are not shown, because the data is empty.

**Map tab**
- A segmented control switches between **Bản đồ | Sơ đồ tuyến**. The schematic needs no map tiles, which also makes the demo safe on the user's ISP DNS.
- The map line and dots take their colours from the tokens, for both leaflet and MapLibre.
- Selecting a station opens a bottom sheet on phones and a left panel on wide web.

**Assistant (Bol)**
- Header: avatar, "Bol", and the subtitle "Trả lời từ lịch tàu chính thức". The new-conversation button is an icon.
- Empty state: Bol waving, "Hỏi mình bất cứ điều gì về tàu Bắc – Nam", and 3 suggestion pills. This replaces the split-flap board.
- User messages are green bubbles. Assistant messages have no bubble. Train codes are pink stubs that act as links.
- The tool-progress indicator is a dot travelling along a line.
- Composer: a pill with a `go` send button.
- The floating window on wide web is anchored bottom-right at 400×min(680, vh−120).

**Settings** is an inset grouped list:
- Ngôn ngữ
- Giao diện (Hệ thống / Sáng / Tối, persisted as `vr.theme`)
- Xem lại giới thiệu
- Giới thiệu (version via expo-constants, timetable source)
- Nâng cao → **Máy chủ**: the existing save/reset/test logic moved unchanged into `settings/server.tsx`

**Shared states:**
- `EmptyState`: Bol pose, title, one line of direction, one action.
- `ErrorView`: maps error codes as today.
- Skeletons replace spinners on lists.

## 4. Web and responsive
`useBreakpoint()`:
- **Compact** (<600) and **medium** (600–1023) use bottom tabs, with content capped at 720 on medium.
- **Expanded** (≥1024) uses a left sidebar tab bar (`tabBarPosition: 'left'` plus a custom tab bar with the brand mark and the Settings link at the bottom).
  - Lists and details are capped at 720.
  - Home is two columns, capped at 1040.
  - The map is full-bleed with a side panel.
- Web interaction: visible focus rings (`web:focus-visible`), hover states on rows and buttons, and the document title set per route.

---

## 5. Image asset order (the user generates these)
**First, save HUST's reference mascot images to** `C:\Users\haing\Documents\datn-assets\reference\` as `parabol-ref-1.png` and `parabol-ref-2.png` (any extension is fine). This folder is deliberately outside the public repo.

**Output** goes to `C:\Users\haing\Documents\datn-assets\generated\` with the filenames below. Implementation copies the chosen files into `apps/mobile/assets/brand/` at display size ×3. Until then the code uses an SVG placeholder Bol.

**Shared character block.** Paste this at the start of every mascot prompt (1–8):
> Use the reference images in C:\Users\haing\Documents\datn-assets\reference\ (parabol-ref-1, parabol-ref-2) as the character model. Character "Bol": a light-pink mascot shaped like the parabolic arch gate of Hanoi University of Science and Technology — a rounded arch / letter-D silhouette with a simple friendly face. Keep the reference's silhouette, proportions, face and limbs exactly; make it our own with one railway touch only: a small deep-green conductor's cap (#0B6B50) with a thin pink band. Style: clean flat vector illustration, soft two-tone shading, no outlines (or a very thin slightly darker pink outline), no texture, no text, no logos. Colours: body pink #F4B9CB, shading #E59AB2, cap #0B6B50, eyes and mouth #14201C, tiny white highlights. Transparent background (PNG with alpha), character centred with about 8% padding, no ground shadow. Every image in this set must look like the same character.

| # | File | Size | Pose / content (append to the block) | Used for |
|---|---|---|---|---|
| 1 | `bol-base.png` | 1024² | Front view, relaxed, gentle closed-mouth smile. | splash, placeholder master |
| 2 | `bol-wave.png` | 1024² | Front view, one arm raised waving hello, cheerful open smile. | onboarding step 1, Home greeting, assistant empty |
| 3 | `bol-present.png` | 1024² | Three-quarter view, one arm opened to its side as if presenting something on its right, confident smile. | onboarding step 2 |
| 4 | `bol-search.png` | 1024² | Holding small binoculars up to its eyes, looking to the side, curious. | no trains found |
| 5 | `bol-oops.png` | 1024² | Sheepish expression, one hand scratching the back of its head, the other holding an unplugged cable, one small sweat drop. | connection/server errors |
| 6 | `bol-ticket.png` | 1024² | Happily holding up a paper train ticket with both hands (pale cream ticket with a green stripe, no readable text). | booking hand-off sheet |
| 7 | `bol-avatar.png` | 1024² | Front view of Bol's whole silhouette, centred so it fits inside a circle with 12% margin, neutral smile. | chat avatar, Home greeting |
| 8 | `bol-glyph.png` | 1024² | Replace the style: single-colour pure white silhouette of Bol with the cap, eyes as cut-out holes, no other detail, transparent background. | Android monochrome icon, FAB, future notification icon |
| 9 | `icon.png` | 1024² | Shared block + "App icon, full-bleed square with no rounded corners (the OS masks it). Solid background #0B6B50. Bol, front view smiling, centred and filling about 62% of the canvas." | launcher icon, favicon (resized) |
| 10 | `adaptive-foreground.png` | 1024² | Shared block + "Bol front view smiling, transparent background, entire character inside the central 60% circle (Android adaptive-icon safe zone)." | Android adaptive icon (bg `#0B6B50` in config) |
| 11 | `scene-day.png` | 1600×2000 | No character. "Portrait 4:5 flat vector illustration: Vietnam's Reunification Express railway curving along the central coast (evoking the Hải Vân Pass) — sea on the left, layered green mountains on the right (tints of #0B6B50), the track entering from the bottom centre and curving into the distance, a small passenger train with white carriages and a deep green stripe on the curve. Calm pale pink sky #FBE3EA fading to warm white at the horizon; top 30% mostly empty sky. Large calm shapes, minimal detail, no people, no text, no logos, no border." | onboarding arch frame (light) |
| 12 | `scene-night.png` | 1600×2000 | Same composition as 11 "at night: deep green-black sky #0F1A17 with a soft moon, sea and hills in dark muted greens, the train's windows warmly lit." | onboarding arch frame (dark) |

Notes:
- Splash = `bol-base.png` on `bol-soft` (light) or `#000` (dark), using expo-splash-screen's `dark` option.
- The favicon is resized from `icon.png`.
- No custom icon set is needed: lucide covers UI icons, and the arch tab icon is drawn in SVG.
- If a pose looks off-model, regenerate it with the base image attached as a second reference.

---

## 6. Implementation and verification
See `docs/superpowers/plans/2026-12-11-redesign.md` (14 tasks in 5 waves, verified facts, theming mechanism, routes, QA loop).

## 7. Amendments after the planning review (2026-12-11)
- Be Vietnam Pro has no `tnum`; times render in fixed-width `Time` slots (font-scale aware) instead of relying on `tabular-nums`.
- Type scale uses Tailwind's standard size keys so `cn()`/tailwind-merge keeps colour and size classes: xs 12/16, sm 13/18, base 16/24, lg 17/22, 2xl 22/28, 3xl 28/32 (Time XL), 4xl 34/41 (large title). No 15 px callout.
- Theming: `global.css` `:root` + `.dark:root` RGB triplets mirrored from `src/design/tokens.ts`; native via NativeWind `colorScheme.set` (Appearance override), web via an explicit `dark` class on `<html>`; non-className consumers read `useTheme().colors`.
- Onboarding = `onboarding/` routes behind `Stack.Protected`; the gate animation is a root overlay.
- Station picker = a route (`/pick-station`), fed by a shared search-draft store (also used by Home and the station screen's prefill).
- Assistant tab label: "Hỏi Bol" / "Ask Bol". Tapping a recent or popular route goes straight to Results for the selected date.
- Desktop sidebar shows on the tab screens only; stack screens (results, train, station, settings) show a back header (persisting the sidebar is deferred to M4).
