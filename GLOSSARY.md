# Vietnam Railway

A timetable and journey-search app for Vietnam Railways (Đường sắt Việt Nam, VNR), with an assistant that answers passengers' questions about trains.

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

### Assistant

**Assistant** (Trợ lý):
The chat feature that answers passengers' questions about trains and stations in natural language, using only timetable data.
_Avoid_: Chatbot, bot

**Conversation** (cuộc trò chuyện):
One continuous exchange between a passenger and the assistant.
_Avoid_: Session, thread

**Turn** (lượt):
One passenger message and the assistant's reply to it.
_Avoid_: Message pair, exchange
