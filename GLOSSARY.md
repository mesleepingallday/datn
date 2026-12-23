# Vietnam Railway

A timetable and journey-search app for Vietnam Railways (Đường sắt Việt Nam, VNR), with live train status for passengers and an assistant that answers their questions about trains.

## Language

### Timetable

**Service date** (ngày khởi hành):
The date a train departs its origin station. All of that train's stop times are resolved against it, even after midnight.
_Avoid_: Departure date, trip date

**Boarding date** (ngày lên tàu):
The date the passenger boards at their own station. Journey search resolves on it, so it can differ from the service date for mid-route boarding.
_Avoid_: Travel date, search date

**Operating days** (ngày chạy):
The weekdays on which a service runs, counted on the service date.
_Avoid_: Schedule days, frequency

**Estimated arrival** (giờ đến dự kiến):
The arrival time at an intermediate stop. VNR publishes only departure times there, so arrival is an estimate.
_Avoid_: Arrival time (when the stop is intermediate)

### Stations and booking

**Station code** (mã ga):
The official VNR short code for a station, such as HNO (Hà Nội), SGO (Sài Gòn) or DNA (Đà Nẵng).
_Avoid_: Station ID, abbreviation

**Booking link** (liên kết đặt vé):
A link to the official VNR booking site for a journey. The app does not sell tickets.
_Avoid_: Purchase link, checkout

**Reference fare** (giá tham khảo):
A base fare read from the official fare page for one train, leg and seat class. It carries the time it was fetched, excludes discounts and can change.
_Avoid_: Price, final price

**Preferred seat** (chỗ mong muốn):
The seat class and kind of place a passenger would like, such as a lower berth in a four-berth compartment. It says nothing about availability, and it has no coach or seat number.
_Avoid_: Selected seat, reserved seat

**Hand-off** (chuyển sang dsvn.vn):
The end of the booking flow: dsvn.vn opens inside the app with the passenger's details filled in. The passenger searches, chooses a seat and pays there.
_Avoid_: Checkout, booking (in the app)

### Assistant

**Assistant** (Trợ lý):
The chat feature that answers passengers' questions about trains and stations in natural language, using only timetable data.
_Avoid_: Chatbot, bot

**Bol**:
The app's mascot, a pink station arch in a conductor's cap, and the name the assistant goes by in the app ("Hỏi Bol" / "Ask Bol"). Bol is the face of the **Assistant**, not a separate feature.
_Avoid_: Robot, avatar (for the assistant itself)

**Conversation** (cuộc trò chuyện):
One continuous exchange between a passenger and the assistant.
_Avoid_: Session, thread

**Turn** (lượt):
One passenger message and the assistant's reply to it.
_Avoid_: Message pair, exchange

### Live status

**Run** (chuyến tàu):
One train on one service date, such as SE3 that left Hà Nội on 10 December. Live status belongs to a run, and the same train code can have two runs on the line at once.
_Avoid_: Trip, service, journey

**Running status** (tình trạng chạy tàu):
What a run is doing now: not departed (chưa khởi hành), on time (đúng giờ), delayed (chậm), stopped (đang dừng) or arrived (đã đến ga cuối). A run is delayed from 5 minutes late.
_Avoid_: State, condition

**Delay** (thời gian chậm):
How many minutes a run is behind its timetable. It keeps growing while the run is stopped.
_Avoid_: Lateness, lag

**Km marker** (lý trình):
A position along the line, counted in km from Hà Nội whichever way the train runs, written `Km 765+200`.
_Avoid_: Distance, mileage

**Estimated position** (vị trí ước tính):
Where a run is computed to be from its timetable and the latest reports. VNR publishes no live positions.
_Avoid_: GPS position, live location

**Expected time** (giờ dự kiến):
The time a run is now expected at a station: its timetable time plus its current delay, or unknown while it is stopped with no estimate.
_Avoid_: ETA, live time

**Incident** (sự cố):
An event on the line that disrupts runs, such as heavy rain, flooding, a fallen tree, a landslide or a technical fault, at a km marker.
_Avoid_: Problem, event, disruption

**Incident stage** (giai đoạn xử lý):
How far an incident has got: announced (đã ghi nhận), being handled (đang khắc phục), line reopened (đã thông tuyến), normal operations (chạy tàu bình thường).
_Avoid_: Incident status

**Operations feed** (nguồn tin vận hành):
The reports about runs and incidents that live status is computed from. In this app a scenario simulates it.
_Avoid_: Data source, live data

**Scenario** (kịch bản):
A scripted set of reports, such as heavy rain and a fallen tree at the Hải Vân pass, played on the demo clock.
_Avoid_: Simulation, script

**Followed run** (chuyến đang theo dõi):
A run a passenger has chosen to follow, optionally with their boarding and alighting stations, so they get its notices.
_Avoid_: Subscription, saved trip

**Notice** (thông báo):
A significant change in a run or an incident that passengers are told about: a stop, a restart, a delay change of 10 minutes or more, a revised estimate, or a new incident stage.
_Avoid_: Alert, notification (the notification is how a notice is shown)


### Accounts

**Account** (tài khoản):
A passenger's identity in the app: a name plus an email address (or, once enabled, a +84 phone number) and a password or Google link. Every passenger needs one to use the assistant.
_Avoid_: Profile, login, user (in passenger-facing text)

**Session** (phiên đăng nhập):
The server-side record that a device is signed in. It lasts 30 days, renews daily and can be revoked. The app keeps its token in secure storage, one per server address.
_Avoid_: Token (it is only how the session is carried), cookie

**Email code / OTP** (mã xác nhận):
The 6-digit one-time code emailed to confirm an address or reset a password. It expires after 5 minutes. Phone sign-in uses the same kind of code by SMS.
_Avoid_: PIN, verification link

**Send cap** (giới hạn gửi mã):
The most codes one email address or phone number can be sent: 3 in 15 minutes and 10 in 24 hours. Over the cap the request looks successful but nothing is sent, so it reveals nothing about the address.
_Avoid_: Throttle, cooldown

**Fail cap** (giới hạn nhập sai):
After 10 wrong codes for one address in 24 hours, checking codes for it is refused. It counts only when a code was actually issued, so guessing at an address with no code cannot lock out its real owner.
_Avoid_: Lockout (for the screen state), ban

**Rate limit** (giới hạn tần suất):
A per-IP cap on sign-in and code requests, separate from the per-address caps. Behind a proxy it needs `TRUST_PROXY_HOPS` set.
_Avoid_: Quota (that word is for the Gemini free tier)

**Breached password** (mật khẩu bị lộ):
A password found in a public breach list (Have I Been Pwned, checked by hash prefix only). It is refused at sign-up and reset.
_Avoid_: Weak password
