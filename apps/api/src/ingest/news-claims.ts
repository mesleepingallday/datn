import { addDays, isValidLocalDate, toInstant, vnToday, type LocalDate } from '@vr/core';
import { cleanText, lowerVi, phrase, TRAIN_PREFIXES, type Passage } from './news-text';

/** What sentences of a news article claim, judged by their words. Accents count. */

const lower = (s: string): string => lowerVi(cleanText(s));

// ---- the line is open again ----

const REOPENED =
  'thông (?:tuyến|đường|tàu|suốt|trở lại)|chạy (?:trở )?lại(?! ga)|(?:hoạt động|lưu thông|khai thác) trở lại|hoạt động bình thường|chạy bình thường|khôi phục';
/** Only a completed form: "đã thông tuyến", not "tối nay thông tuyến" or "chi 5 tỷ khôi phục". */
const HAS_REOPENED = phrase(`(?:đã|vừa)(?: được| chính thức| cơ bản| hoàn toàn)* (?:${REOPENED})`);
/** "Hầm đường sắt đã thông trong chiều 21/4", "đã thông lúc 9h": the clause has to name the railway. */
const HAS_OPENED_AT = phrase('đã thông(?= (?:(?:trong|vào|lúc|hồi|từ) )?(?:khoảng )?(?:\\d|ngày|sáng|trưa|chiều|tối|đêm))');
const REGULAR = phrase('(?:chạy|tàu|hoạt động|khai thác|lưu thông|lại) bình thường');
const RAILWAY = phrase('đường sắt', 'tàu', 'tuyến', 'đường ray');
const CLOSED_AGAIN = 'lại (?:bị )?(?:sạt|tê liệt|tắc|ách tắc|ngập|sập|hỏng|gián đoạn)';
const NOT_OPEN = phrase(
  'chưa', 'không thể', 'nhưng', 'quốc lộ', 'ql ?\\d+\\p{L}?', 'tỉnh lộ', 'cao tốc', 'đường bộ', 'điện lưới', CLOSED_AGAIN,
  'vẫn', 'còn', 'dự kiến', 'sẽ', 'nếu', 'một phần', '(?:1|một) trong',
  'một chiều', 'mục tiêu', 'hiện trường', 'tiếp tục bị', 'đang được', 'chờ',
);
/** The railway itself; "tàu" may be one train and "tuyến" a road. */
const TRACK = phrase('đường sắt', 'đường ray', 'khu gian');
const TITLE_NOT_OPEN = phrase('chưa', 'không thể', CLOSED_AGAIN, 'dự kiến', 'sẽ', 'nếu');

/**
 * Whether `sentence` says that trains pass again, with nothing in it or in the
 * title that denies, postpones or limits this. A wrong "open" does the most
 * harm, so an unclear sentence does not count.
 */
export function saysReopened(sentence: string, title: string, regular: boolean, now: Date): boolean {
  const s = lower(sentence);
  const isDone = HAS_REOPENED.test(s) || clausesOf(s).some(opensAt) || isReopenedByTime(sentence, now);
  return (
    isDone && RAILWAY.test(s) && (!regular || REGULAR.test(s)) && !/[?%]/.test(s) && !NOT_OPEN.test(s) && !TITLE_NOT_OPEN.test(lower(title))
  );
}

// ---- the line is open again, told without "đã" ----

const SOME = '(?:\\d+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|vài|mấy|nhiều)';
const OPENS = phrase('thông (?:tuyến|suốt|trở lại)|(?:hoạt động|lưu thông|khai thác) trở lại');
/** The sentence wishes, orders or expects it, or tells what came next. */
const NOT_DONE = phrase(
  'mục tiêu', 'kế hoạch', 'phương án', 'yêu cầu', 'đề nghị', 'chỉ đạo', 'lệnh', 'giao(?! thông)', 'nhiệm vụ', 'hứa', 'cam kết', '(?:hy|hi|kỳ|kì) vọng',
  'mong', 'muốn', 'quyết tâm', 'phấn đấu', 'cố gắng', 'ước', 'ước tính', 'dự tính', 'có thể', 'đang', 'mới', 'thì', 'nữa', '(?:giờ|tiếng|phút|ngày|đêm|tuần) tới',
  '(?:chậm|sớm|muộn) nhất', 'tối đa', 'trước (?:khoảng )?\\d+', 'trong (?:hôm nay|ngày|sáng|trưa|chiều|tối|đêm|tuần|tháng)', '(?:ngày|sáng|trưa|chiều|tối|đêm) mai',
);
/** Before the reopening: it is denied, a duty, a purpose or only begun. */
const NOT_DONE_BEFORE = phrase('không(?! có (?:thương vong|thiệt hại|ai|người))', 'phải', 'cần', 'nên', 'để', 'nhằm', 'kịp', 'khó', 'sớm', 'bắt đầu', 'tiến hành', 'chuẩn bị', 'việc',
  'sẵn sàng', 'sắp', 'dự định', 'xin', 'đề xuất', 'đề ra', 'đặt ra', 'cho phép', 'hướng dẫn', 'hỗ trợ');
/** "Mai thông tuyến"; "Hoàng Mai" is a place. */
const TOMORROW_ALONE = /(?<!\p{L})mai(?!\p{L})|^["'(\s-]*Mai\s/u;
/** The railway as what is opened. */
const TRACK_FIRST = /^(?:(?:toàn(?: bộ)?|cả|các|hai|những) )?(?:tuyến|đoạn|đường sắt|đường ray|khu gian|hầm)(?!\p{L})/u;
const GETS_OPENED = /(?:^| )(?:được|chính thức|cơ bản|hoàn toàn)$/u;
/**
 * The only words, besides names and numbers, that may stand between the railway
 * and its reopening: any verb there ("xin", "hẹn", "lo") could turn the sense.
 */
const PLACE_WORDS = new Set(
  ('toàn bộ cả các hai những tuyến đoạn đường sắt ray khu gian đoạn hầm cầu đèo ga núi sông qua từ đến giữa và ở tại thuộc trên địa bàn vực tỉnh thành phố ' +
    'huyện quận xã phường thị trấn miền trung bắc nam - – km lý trình này').split(' '),
);
/** After the reopening, "đoạn" or "đến" would limit it. */
const AFTER_WORDS = new Set('trở lại đường sắt tuyến bắc nam - này hoàn toàn'.split(' '));
/** Whether `raw` holds only `words`, names and numbers. In a text all in capitals, names cannot be told. */
function hasOnly(raw: string, words: Set<string>): boolean {
  if (/\p{Lu}{2}/u.test(raw) && !/\p{Ll}/u.test(raw)) return false;
  return raw.split(/[\s()]+/).every((w) => w === '' || words.has(lowerVi(w)) || /^(?:\p{Lu}\p{Ll}*|\p{Lu}{2}\.?|\d[\d+.]*|km\d[\d+.]*)(?:-\p{Lu}\p{Ll}*)?$/u.test(w));
}

const PART = '(?:sáng|trưa|chiều|tối|đêm|khuya)';
const DATE = '(?:(?:ngày|hôm) )?\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{4})?|ngày \\d{1,2} tháng \\d{1,2}(?: năm \\d{4})?';
/** A time of day, with its part of the day and its day: "9h", "10h sáng 16/10", "9 giờ 30 phút hôm qua". */
const TIMED =
  '(?<hour>\\d{1,2})(?: ?(?:h|giờ)(?: ?(?<min>\\d{2})(?!\\d)(?: ?phút)?)?|:(?<min2>\\d{2}))' +
  `(?: (?<part>${PART}))?(?: \\(?(?<day>${DATE}|cùng ngày|hôm nay|hôm qua|nay|qua)\\)?)?(?![\\p{L}\\d/-])`;
const CLOCKS = new RegExp(`(?<![\\d+.,/:-])${TIMED}`, 'gu');
const CLOCK = TIMED.replace(/\?<\w+>/g, '?:');
/** A day that is named but not understood. */
const UNKNOWN_DAY = /^,? ?(?:(?:vào|ngày|hôm) )?(?:\d|thứ |chủ nhật|mai|kia|mốt|tuần)/u;
/** "Sau hơn một ngày", "sau 2 giờ"; not "sau 2 giờ chiều". */
const LENGTH =
  `sau (?:(?:hơn|gần|khoảng|chừng|trên|tầm|đúng|chỉ) )*(?:${SOME}|nửa) ?(?:giờ|tiếng|phút|ngày|đêm|tuần|h)(?: (?:đêm|rưỡi|đồng hồ))?(?: ?\\d{1,2} phút)?` +
  `(?![\\p{L}\\d])(?! (?:${PART}|nay|này|ngày|hôm|cùng ngày|thứ|trước|sau|\\d))`;
const LENGTHS = new RegExp(`(?<!\\p{L})${LENGTH}`, 'gu');
const WORK = phrase('khắc phục', 'xử lý', 'sửa', 'sửa chữa', 'nỗ lực', 'khẩn trương', 'tập trung', 'cứu hộ', 'thi công');
const AT = '(?:(?:lúc|vào|vào lúc|từ|hồi|khoảng|tầm) )+';
const STARTS_WITH_LENGTH = new RegExp(`^(?:chỉ )?${LENGTH}`, 'u');
const ENDS_WITH_CLOCK = new RegExp(`(?<!\\p{L})${AT}${CLOCK}$`, 'u');
const SINCE_EVENT = /^sau (?:khi|vụ|sự cố|trận|đợt|cơn|tai nạn|mưa|bão|lũ|sạt lở)(?!\p{L})/u;
const ONLY_CLOCK = new RegExp(`^(?:${PART}(?: nay| qua)? )?(?:đến )?(?:${AT})?${CLOCK}$`, 'u');
/** The time at the start of a clause: "lúc 9h đường sắt ...". */
const TIME_FIRST = new RegExp(`^(?:(?:đến )?(?:${AT})?${CLOCK}|${LENGTH}) `, 'u');

const clausesOf = (s: string): string[] => s.split(/;|,(?!\d)/).map((clause) => clause.trim());
const opensAt = (clause: string): boolean => HAS_OPENED_AT.test(clause) && TRACK.test(clause);

/** The parts of the day by the hour they start. "Tối nay" said at noon is still to come. */
const STARTS: [RegExp, number][] = [
  [phrase('chiều nay'), 12],
  [phrase('tối nay'), 18],
  [phrase('đêm nay'), 21],
];

/** The hour on the 24-hour clock: "9h tối" is 21. */
function hourOf(hour: number, part: string | undefined): number {
  if (hour >= 12) return part === 'đêm' && hour === 12 ? 24 : hour;
  const isLate = part === 'chiều' || part === 'tối' || (part === 'trưa' && hour < 4) || ((part === 'đêm' || part === 'khuya') && hour > 5);
  return isLate ? hour + 12 : hour;
}

/** Whether `s` names a time or a day that is later than `now`, or that cannot be told from one. */
function namesLater(s: string, now: Date): boolean {
  const today = vnToday(now);
  if (daysIn(s, today).some((day) => day > today)) return true;
  if (STARTS.some(([part, hour]) => part.test(s) && toInstant(today, 0, hour * 60) > now)) return true;
  // "Sau 18 giờ" can also mean "after 18:00", unless more words say that it is a length.
  const rest = s.replace(LENGTHS, (whole, at: number) => {
    const next = clausesOf(s.slice(at + whole.length))[0]!;
    return /hơn|gần/.test(whole) || WORK.test(next) || DISRUPTION.test(next) ? ' '.repeat(whole.length) : whole;
  });
  return [...rest.matchAll(CLOCKS)].some((m) => {
    if (UNKNOWN_DAY.test(rest.slice(m.index + m[0].length).trimStart())) return true;
    const { hour, min, min2, part, day } = m.groups!;
    const isYesterday = day === 'qua' || day === 'hôm qua';
    const date = isYesterday ? addDays(today, -1) : /\d/.test(day ?? '') ? daysIn(`ngày ${day!.replace(/^(?:ngày|hôm) /, '')}`, today)[0] : today;
    return !date || toInstant(date, 0, hourOf(Number(hour), part) * 60 + Number(min ?? min2 ?? 0)) > now;
  });
}

/** Whether `text` starts with the length of a closure and says nothing else of it: not "sau 2 giờ là điều khó". */
function isClosureLength(text: string): boolean {
  const length = STARTS_WITH_LENGTH.exec(text);
  if (!length) return false;
  const next = text.slice(length[0].length).trim().replace(/^(?:(?:bị|do|vì|kể từ|liên tục) )+/, '');
  return next === '' || next.search(DISRUPTION) === 0 || next.search(WORK) === 0;
}

/**
 * Whether a sentence without "đã" tells of a reopening that is done, because it
 * gives its time or how long the closure was: "Khoảng 9h, đường sắt thông tuyến",
 * "... cắt cây, thông tuyến đường sắt sau 2 giờ". The time has to belong to the
 * reopening and to be past.
 */
function isReopenedByTime(sentence: string, now: Date): boolean {
  const raw = cleanText(sentence).replace(/[\s.!…"')\]]+$/, '');
  const s = lowerVi(raw);
  if (NOT_DONE.test(s) || TOMORROW_ALONE.test(raw) || namesLater(s, now)) return false;
  const clauses = clausesOf(s);
  const i = clauses.findIndex((clause) => OPENS.test(clause));
  if (i === -1 || !TRACK.test(clauses[i]!)) return false;
  const clause = clauses[i]!;
  const rawClause = clausesOf(raw)[i]!; // the same positions, with capitals
  const opens = OPENS.exec(clause)!;
  const before = clause.slice(0, opens.index).trim();
  const end = opens.index + opens[0].length;
  const after = clause.slice(end);
  if (NOT_DONE_BEFORE.test([...clauses.slice(0, i), before].join(', '))) return false;
  if (clauses.slice(i + 1).some((c) => DISRUPTION.test(c) && !c.startsWith('sau '))) return false;

  // What follows "sau" is the closure. Before it only the time may stand: "lúc 9h", not "lúc 9h cho tàu hàng".
  const since = after.search(/(?<!\p{L})sau /u);
  const closure = since === -1 ? '' : after.slice(since);
  const own = (since === -1 ? after : after.slice(0, since)).trimEnd();
  const clock = ENDS_WITH_CLOCK.exec(own);
  if (!hasOnly(rawClause.slice(end, end + (clock?.index ?? own.length)), AFTER_WORDS)) return false;
  const hasLength = isClosureLength(closure);
  if (closure !== '' && !hasLength && !SINCE_EVENT.test(closure)) return false;
  const isTimedAfter = clock !== null || hasLength;
  const previous = clauses[i - 1] ?? '';
  // "Cắt cây, thông tuyến đường sắt sau 2 giờ" says who did it; after "theo ông Nam" it may be a hope.
  if (before === '') return isTimedAfter && !previous.startsWith('theo ');

  const time = TIME_FIRST.exec(before)?.[0] ?? '';
  let opened = before.slice(time.length);
  if (!TRACK_FIRST.test(opened)) return false;
  while (GETS_OPENED.test(opened)) opened = opened.replace(GETS_OPENED, '');
  // "Đoạn đường sắt bị sạt lở được thông tuyến"
  const hit = opened.search(/ bị /);
  if (hit !== -1 && opened.slice(hit + 4).search(DISRUPTION) === 0 && opened.length < before.length - time.length) opened = opened.slice(0, hit);
  if (!hasOnly(rawClause.slice(time.length, time.length + opened.length), PLACE_WORDS)) return false;
  return isTimedAfter || time !== '' || ONLY_CLOCK.test(previous) || STARTS_WITH_LENGTH.test(previous);
}

// ---- a live event ----

const NOT_LIVE = phrase(
  'bác tin', 'bác bỏ', 'tin giả', 'tin đồn', 'sai sự thật', 'không có chuyện', 'diễn tập', 'giả định',
  'nhìn lại', 'năm ngoái', 'năm trước', 'tháng trước', 'tuần trước', `${SOME} ngày trước`,
  'cáo trạng', 'xét xử', 'khởi tố', 'ký ức', 'không xảy ra(?! thương vong| thiệt hại)', 'đề phòng', 'ứng phó(?! sự cố)',
  `cách đây (?:khoảng |hơn |gần )?${SOME} (?:ngày|tuần|tháng|năm)`,
);

/** Whether `text` denies the event, or tells of a drill or of the past. "Cách đây 2 giờ" is live. */
export const isNotLive = (text: string): boolean => NOT_LIVE.test(lower(text));

/** A clause about trains or the railway: by word, or by a code such as "SE1". */
const OF_TRAINS = phrase('đường sắt', 'tàu', 'đường ray', `(?:${TRAIN_PREFIXES.join('|').toLowerCase()}) ?\\d{1,3}`);
const UNAFFECTED = phrase(
  'không bị chậm', 'chạy đúng giờ', 'không (?:bị |gây )?ảnh hưởng(?! (?:đến |tới )?(?:tính mạng|sức khỏe|hành khách|khách|người))',
);

const STOPPED_OR_LATE = phrase('(?<!không |không bị |không phải )(?:dừng|chậm)');

/** Whether `text` says that trains or the railway run as usual, and of no train that it is stopped or late. */
export function saysUnaffected(text: string): boolean {
  const clauses = lower(text).split(/[,;]/).filter((clause) => OF_TRAINS.test(clause));
  return clauses.some((clause) => UNAFFECTED.test(clause)) && !clauses.some((clause) => STOPPED_OR_LATE.test(clause));
}

const DISRUPTION = phrase(
  'sạt', 'sạt lở', 'sụt', 'trật bánh', 'trật ray', 'lật', 'ngập', 'lũ', 'mưa lớn', 'bão', 'sập', 'đổ', 'đá rơi', 'vùi lấp', 'cuốn trôi', 'xói lở',
  'tê liệt', 'phong tỏa', 'ách tắc', 'tắc', 'kẹt', 'dừng', 'chậm', 'trễ', 'va chạm', 'tông', 'đâm', 'tai nạn', 'gặp nạn', 'hư hỏng', 'hỏng', 'đứt',
  'sự cố', 'cháy', 'gián đoạn',
);

const REOPENING = phrase(REOPENED);

/** Whether `text` names a disruption or its end. */
export const namesDisruption = (text: string): boolean => DISRUPTION.test(lower(text)) || REOPENING.test(lower(text));

const FORECAST = new RegExp(phrase('dự báo', 'nguy cơ', 'cảnh báo', 'có thể', 'dự kiến', 'kế hoạch', 'sẽ').source, 'gu');
const TITLE_FORECAST = phrase('dự báo', 'nguy cơ', 'cảnh báo');
const PLACE = new RegExp(`${phrase('ga', 'khu gian', 'khu đoạn').source}|km ?\\d`, 'gu');

/**
 * Whether the event is only forecast or planned: such a word stands before the
 * quote, before the place in it, or before any disruption in the sentence. After
 * the disruption it is about what comes next: "Sạt lở gần ga Huế, dự kiến 18h
 * thông tuyến".
 */
export function isForecast({ text, start, end }: Passage): boolean {
  const s = lowerVi(text);
  const lastPlace = Math.max(-1, ...[...s.slice(start, end).matchAll(PLACE)].map((m) => start + m.index));
  return [...s.matchAll(FORECAST)].some(({ index }) => index < start || index < lastPlace || !DISRUPTION.test(s.slice(0, index)));
}

/** Words that make a sentence about what might happen. */
const NOT_A_FACT = phrase('nếu', 'có thể', 'khi có', 'trường hợp', 'phòng (?:chống|tránh|ngừa)', '(?:để|nhằm|tránh) (?:tránh|ngăn|bị)', 'ngăn');
/** Whether `text` states a disruption as a fact: nothing before it makes it a forecast or a condition. */
export function statesDisruption(text: string): boolean {
  const at = lower(text).search(DISRUPTION);
  return at !== -1 && !NOT_A_FACT.test(lower(text)) && ![...lower(text).matchAll(FORECAST)].some((m) => m.index < at);
}

const REPAIR = phrase('kiểm tra', 'khắc phục', 'xử lý', 'sửa', 'sửa chữa', 'dọn', 'giải tỏa', 'gia cố', 'cứu hộ', 'khôi phục', 'thông tuyến');
/** Whether a forecast or plan in `text` is of a disruption: "dự kiến phong tỏa", not "dự kiến xử lý điểm sạt lở". */
export function plansDisruption(text: string): boolean {
  const s = lower(text);
  return [...s.matchAll(FORECAST)].some(({ index }) => {
    const planned = s.slice(index);
    const at = planned.search(DISRUPTION);
    return at !== -1 && !REPAIR.test(planned.slice(0, at));
  });
}

/** Whether a title warns of an event instead of reporting one. */
export function isWarning(title: string): boolean {
  const s = lower(title);
  const at = s.search(TITLE_FORECAST);
  return at !== -1 && !DISRUPTION.test(s.slice(0, at));
}

const CONDITION = phrase('nếu', 'có thể');
const LATE = phrase('chậm', 'trễ', 'muộn');

/** Whether the delay `sentence` speaks of is denied, past, conditional or only expected. */
export function isDoubtfulDelay(sentence: string): boolean {
  const s = lower(sentence);
  const late = s.search(LATE);
  return NOT_LIVE.test(s) || CONDITION.test(s) || [...s.matchAll(FORECAST)].some((m) => m.index < late);
}

// ---- dates ----

/** An event is live for this many days. */
export const MAX_DAYS_SINCE = 2;
/** A year that something is compared with: "lớn nhất kể từ năm 2020". */
const COMPARED = /(?<!\p{L})(?:kể từ|từ năm|so với)[^.,;]{0,30}?\d{4}(?!\d)/gu;
const FULL_DATE = /(?<!\d)(\d{1,2})(?:\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*|\s+tháng\s+(\d{1,2})(?:\s+năm\s+|\s*[,/-]\s*))(\d{4})(?!\d)/gu;
/** Needs a word for a day, so that "1/3 toa tàu" is not a date. With a dash, "tối 2-3 giờ" is none either. */
const DAY_MONTH = new RegExp(
  '(?<!\\p{L})(?:(?:ngày|sáng|trưa|chiều|tối|đêm|khuya|nay|qua|hôm|vào|hồi)\\s*\\(?\\s*(\\d{1,2})\\s*\\/\\s*(\\d{1,2})' +
    '|(?:ngày|sáng|trưa|chiều|tối|đêm|khuya|nay|qua|hôm)\\s*\\(?(\\d{1,2})-(\\d{1,2})(?!\\s*(?:giờ|tiếng|phút|ngày|h(?!\\p{L})))' +
    '|ngày\\s+(\\d{1,2})\\s+tháng\\s+(\\d{1,2}))(?![\\d/-])',
  'gu',
);
const YEAR = /(?:(?<!\p{L})năm\s+|(?<!\d)\d{1,2}\s*[/-]\s*)(\d{4})(?!\d)/gu;

/** Whether `date` is too long ago for a live event, or after `today`. */
export const isOtherDay = (date: LocalDate, today: LocalDate, maxDays = MAX_DAYS_SINCE): boolean => date < addDays(today, -maxDays) || date > today;

const localDate = (y: number | string, m: string, d: string): LocalDate | null => {
  const date = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isValidLocalDate(date) ? date : null;
};

/** The day `d`/`m` nearest to `today`. */
function nearest(d: string, m: string, today: LocalDate): LocalDate | null {
  const year = Number(today.slice(0, 4));
  const away = (date: LocalDate) => Math.abs(Date.parse(date) - Date.parse(today));
  const dates = [year - 1, year, year + 1].flatMap((y) => localDate(y, m, d) ?? []);
  return dates.sort((a, b) => away(a) - away(b))[0] ?? null;
}

type Part = string | undefined;
const fullDate = (_: string, d: string, m1: Part, m2: Part, y: string): LocalDate | null => localDate(y, (m1 ?? m2)!, d);
const dayMonth = (parts: Part[], today: LocalDate): LocalDate | null => {
  const [d, m] = parts.filter((p) => p !== undefined);
  return nearest(d!, m!, today);
};

/** The days that `s` names by number. */
function daysIn(s: string, today: LocalDate): LocalDate[] {
  const full = [...s.matchAll(FULL_DATE)].map((m) => fullDate(m[0], m[1]!, m[2], m[3], m[4]!));
  const short = [...s.replace(FULL_DATE, ' ').matchAll(DAY_MONTH)].map((m) => dayMonth(m.slice(1), today));
  return [...full, ...short].filter((day) => day !== null);
}

const NEAR_DAY = new RegExp(phrase('(?:hôm|sáng|trưa|chiều|tối|đêm) (nay|qua)').source, 'gu');

/**
 * Whether `sentence` dates the reopening today or yesterday: in its clause, or
 * in the one before when that tells of no disruption ("Ngày 21/4, hầm đã thông").
 */
export function namesReopeningDay(sentence: string, today: LocalDate): boolean {
  const clauses = clausesOf(lower(sentence));
  const i = clauses.findIndex((clause) => HAS_REOPENED.test(clause) || opensAt(clause) || OPENS.test(clause));
  if (i === -1) return false;
  const previous = clauses[i - 1] ?? '';
  const text = `${DISRUPTION.test(previous) ? '' : previous} ${clauses[i]}`;
  const yesterday = addDays(today, -1);
  const days = [...daysIn(text, today), ...[...text.matchAll(NEAR_DAY)].map((m) => (m[1] === 'nay' ? today : yesterday))];
  return days.length > 0 && days.every((day) => day === today || day === yesterday);
}

const TOMORROW = '(?:ngày|sáng|trưa|chiều|tối|đêm) mai';
const TOMORROWS = new RegExp(phrase(TOMORROW).source, 'gu');
const NOT_TODAY = phrase(TOMORROW, 'hôm qua', 'hôm kia', 'đêm qua', 'tối qua', 'chiều qua');
/** A month by its number, told as past: "hồi tháng 4", "tháng 11 vừa qua". */
const PAST_MONTH = /(?<!\p{L})(?:hồi tháng (\d{1,2})|tháng (\d{1,2}) vừa (?:qua|rồi))(?![\p{L}\d])/gu;
const EXPECTED = phrase(TOMORROW, 'dự kiến', 'dự tính', 'ước tính', 'phấn đấu', 'kế hoạch', 'sẽ');

/** The clause of `s` that holds `at`, and where it starts. */
function clauseAt(s: string, at: number): { from: number; clause: string } {
  const from = Math.max(...[',', ';', '('].map((c) => s.lastIndexOf(c, at))) + 1;
  return { from, clause: s.slice(from).split(/[,;)]/, 1)[0]! };
}

/** Whether the day at `at` in `s` is that of a plan which is no disruption. */
function isPlannedWork(s: string, at: number): boolean {
  const { clause } = clauseAt(s, at);
  return EXPECTED.test(clause) && !DISRUPTION.test(clause);
}

/**
 * Whether the day at `at` in `s` is when the line is expected to reopen: its
 * clause says so, and a disruption is named before that clause.
 */
function isExpectedReopening(s: string, at: number): boolean {
  const { from, clause } = clauseAt(s, at);
  return DISRUPTION.test(s.slice(0, from)) && EXPECTED.test(clause) && REOPENING.test(clause) && !DISRUPTION.test(clause);
}

/** Whether `text` speaks of tomorrow, other than as the time of the expected reopening. */
export function isForTomorrow(text: string): boolean {
  const s = lower(text);
  return [...s.matchAll(TOMORROWS)].some((m) => !isExpectedReopening(s, m.index));
}

/**
 * Whether `text` names a day more than `maxDays` ago, a day to come (other than
 * that of the expected reopening, or `withPlans` of any planned work), a past
 * month, or a month or year of an earlier year. With `todayOnly`, any day but
 * today counts.
 */
export function namesOtherDay(
  text: string,
  today: LocalDate,
  { todayOnly = false, maxDays = MAX_DAYS_SINCE, withPlans = false }: { todayOnly?: boolean; maxDays?: number; withPlans?: boolean } = {},
): boolean {
  const s = lower(text);
  let other = (todayOnly && NOT_TODAY.test(s)) || [...s.matchAll(PAST_MONTH)].some((m) => Number(m[1] ?? m[2]) !== Number(today.slice(5, 7)));
  // What has been judged is blanked, so that positions stay those in `s`.
  const blank = (whole: string) => ' '.repeat(whole.length);
  /** Judged as a day, not by its year: 31/12 of last year may be yesterday. */
  const judge = (whole: string, date: LocalDate | null, at: number): string => {
    if (!date) return whole;
    const isExpected = date > today && (isExpectedReopening(s, at) || (withPlans && isPlannedWork(s, at)));
    const isOther = todayOnly ? date !== today : isOtherDay(date, today, maxDays) && !isExpected;
    if (isOther) other = true;
    return blank(whole);
  };
  const rest = s
    .replace(COMPARED, blank)
    .replace(FULL_DATE, (whole, d: string, m1: Part, m2: Part, y: string, at: number) => judge(whole, fullDate(whole, d, m1, m2, y), at))
    .replace(DAY_MONTH, (whole, ...args: unknown[]) => judge(whole, dayMonth(args.slice(0, 6) as Part[], today), args[6] as number));
  return other || [...rest.matchAll(YEAR)].some((m) => m[1]! < today.slice(0, 4));
}

// ---- another railway ----

/** Kép station; in lower case the word means "double". */
const KEP = /(?<!\p{L})Kép(?!\p{L})/u;
const OTHER_LINE = phrase(
  'metro', 'tàu điện', 'đường sắt đô thị', 'nhổn', 'bến thành', 'suối tiên', 'cát linh',
  'hải phòng', 'lào cai', 'yên bái', 'yên viên', 'đồng đăng', 'lạng sơn', 'hạ long', 'thái nguyên', 'quán triều', 'lưu xá', 'trại mát', 'đà lạt',
  'trung quốc', 'đài loan', 'ấn độ', 'nhật bản', 'hàn quốc', 'triều tiên', 'thái lan', 'campuchia', 'indonesia', 'malaysia', 'myanmar', 'philippines',
  'pakistan', 'bangladesh', 'sri lanka', 'nepal', 'iran', 'thổ nhĩ kỳ', 'ai cập', 'ukraine', 'ba lan', 'hy lạp', 'tây ban nha', 'bồ đào nha', 'italy',
  'canada', 'mexico', 'argentina', 'brazil', 'australia',
);
/** Short names that are also words or parts of names here: "Mỹ Đức" is a station, "gió Lào" a wind. */
const SHORT_COUNTRY = /(?<!\p{L})(?:[Ởở]|[Tt]ại|[Nn]ước)\s+(?:Mỹ|Lào|Anh|Đức|Pháp|Ý|Nga|Áo|Séc|Úc)(?!\p{L}|\s+\p{Lu})/u;

/** Whether `text` names a metro, another railway line or a place abroad. */
export const namesOtherLine = (text: string): boolean => OTHER_LINE.test(lower(text)) || KEP.test(cleanText(text)) || SHORT_COUNTRY.test(cleanText(text));
