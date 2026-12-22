import { addDays, isValidLocalDate, type LocalDate } from '@vr/core';
import { cleanText, lowerVi, phrase, type Passage } from './news-text';

/** What sentences of a news article claim, judged by their words. Accents count. */

const lower = (s: string): string => lowerVi(cleanText(s));

// ---- the line is open again ----

const REOPENED =
  'thông (?:tuyến|đường|tàu|suốt|trở lại)|chạy (?:trở )?lại(?! ga)|(?:hoạt động|lưu thông|khai thác) trở lại|hoạt động bình thường|chạy bình thường|khôi phục';
/** Only a completed form: "đã thông tuyến", not "tối nay thông tuyến" or "chi 5 tỷ khôi phục". */
const HAS_REOPENED = phrase(`(?:đã|vừa)(?: được| chính thức| cơ bản| hoàn toàn)* (?:${REOPENED})`);
const REGULAR = phrase('(?:chạy|tàu|hoạt động|khai thác|lưu thông|lại) bình thường');
const RAILWAY = phrase('đường sắt', 'tàu', 'tuyến', 'đường ray');
const CLOSED_AGAIN = 'lại (?:bị )?(?:sạt|tê liệt|tắc|ách tắc|ngập|sập|hỏng|gián đoạn)';
const NOT_OPEN = phrase(
  'chưa', 'không thể', 'nhưng', 'quốc lộ', 'ql ?\\d+\\p{L}?', 'tỉnh lộ', 'cao tốc', 'đường bộ', 'điện lưới', CLOSED_AGAIN,
  'vẫn', 'còn', 'dự kiến', 'sẽ', 'nếu', 'một phần', '(?:1|một) trong',
);
const TITLE_NOT_OPEN = phrase('chưa', 'không thể', CLOSED_AGAIN, 'dự kiến', 'sẽ', 'nếu');

/**
 * Whether `sentence` says that trains pass again, with nothing in it or in the
 * title that denies, postpones or limits this. A wrong "open" does the most
 * harm, so an unclear sentence does not count.
 */
export function saysReopened(sentence: string, title: string, regular: boolean): boolean {
  const s = lower(sentence);
  return (
    HAS_REOPENED.test(s) && RAILWAY.test(s) && (!regular || REGULAR.test(s)) && !s.includes('?') && !NOT_OPEN.test(s) && !TITLE_NOT_OPEN.test(lower(title))
  );
}

// ---- a live event ----

const SOME = '(?:\\d+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|vài|mấy|nhiều)';
const NOT_LIVE = phrase(
  'bác tin', 'bác bỏ', 'tin giả', 'tin đồn', 'sai sự thật', 'không có chuyện', 'diễn tập', 'giả định',
  'nhìn lại', 'năm ngoái', 'năm trước', 'tháng trước', 'tuần trước', `${SOME} ngày trước`,
  `cách đây (?:khoảng |hơn |gần )?${SOME} (?:ngày|tuần|tháng|năm)`,
);

/** Whether `text` denies the event, or tells of a drill or of the past. "Cách đây 2 giờ" is live. */
export const isNotLive = (text: string): boolean => NOT_LIVE.test(lower(text));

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
const MAX_DAYS_SINCE = 2;
/** A year that something is compared with: "lớn nhất kể từ năm 2020". */
const COMPARED = /(?<!\p{L})(?:kể từ|từ năm|so với)[^.,;]{0,30}?\d{4}(?!\d)/gu;
const FULL_DATE = /(?<!\d)(\d{1,2})(?:\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*|\s+tháng\s+(\d{1,2})(?:\s+năm\s+|\s*[,/-]\s*))(\d{4})(?!\d)/gu;
/** Needs a word for a day, so that "1/3 toa tàu" is not a date. */
const DAY_MONTH = /(?<!\p{L})(?:(?:ngày|sáng|trưa|chiều|tối|đêm|khuya|nay|qua)\s*\(?\s*(\d{1,2})\s*\/\s*(\d{1,2})|ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2}))(?![\d/])/gu;
const YEAR = /(?:(?<!\p{L})năm\s+|(?<!\d)\d{1,2}\s*[/-]\s*)(\d{4})(?!\d)/gu;

/** Whether `date` is too long ago for a live event, or after `today`. */
export const isOtherDay = (date: LocalDate, today: LocalDate): boolean => date < addDays(today, -MAX_DAYS_SINCE) || date > today;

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

const EXPECTED = phrase('dự kiến', 'dự tính', 'ước tính', 'phấn đấu', 'kế hoạch', 'sẽ');

/**
 * Whether the day at `at` in `s` is when the line is expected to reopen: its
 * clause says so, and a disruption is named before that clause.
 */
function isExpectedReopening(s: string, at: number): boolean {
  const from = Math.max(...[',', ';', '('].map((c) => s.lastIndexOf(c, at))) + 1;
  const clause = s.slice(from).split(/[,;)]/, 1)[0]!;
  return DISRUPTION.test(s.slice(0, from)) && EXPECTED.test(clause) && REOPENING.test(clause) && !DISRUPTION.test(clause);
}

/**
 * Whether `text` names a day more than two days ago, a day to come (other than
 * that of the expected reopening), or a month or year of an earlier year.
 */
export function namesOtherDay(text: string, today: LocalDate): boolean {
  const s = lower(text);
  let other = false;
  // What has been judged is blanked, so that positions stay those in `s`.
  const blank = (whole: string) => ' '.repeat(whole.length);
  /** Judged as a day, not by its year: 31/12 of last year may be yesterday. */
  const judge = (whole: string, date: LocalDate | null, at: number): string => {
    if (!date) return whole;
    if (isOtherDay(date, today) && !(date > today && isExpectedReopening(s, at))) other = true;
    return blank(whole);
  };
  type Part = string | undefined;
  const rest = s
    .replace(COMPARED, blank)
    .replace(FULL_DATE, (whole, d: string, m1: Part, m2: Part, y: string, at: number) => judge(whole, localDate(y, (m1 ?? m2)!, d), at))
    .replace(DAY_MONTH, (whole, d1: Part, m1: Part, d2: Part, m2: Part, at: number) => judge(whole, nearest((d1 ?? d2)!, (m1 ?? m2)!, today), at));
  return other || [...rest.matchAll(YEAR)].some((m) => m[1]! < today.slice(0, 4));
}

// ---- another railway ----

const OTHER_LINE = phrase(
  'metro', 'tàu điện', 'đường sắt đô thị', 'nhổn', 'bến thành', 'suối tiên', 'cát linh',
  'hải phòng', 'lào cai', 'yên bái', 'yên viên', 'đồng đăng', 'lạng sơn', 'hạ long', 'thái nguyên', 'quán triều',
  'trung quốc', 'đài loan', 'ấn độ', 'nhật bản', 'hàn quốc', 'triều tiên', 'thái lan', 'campuchia', 'indonesia', 'malaysia', 'myanmar', 'philippines',
  'pakistan', 'bangladesh', 'sri lanka', 'nepal', 'iran', 'thổ nhĩ kỳ', 'ai cập', 'ukraine', 'ba lan', 'hy lạp', 'tây ban nha', 'bồ đào nha', 'italy',
  'canada', 'mexico', 'argentina', 'brazil', 'australia',
);
/** Short names that are also words or parts of names here: "Mỹ Đức" is a station, "gió Lào" a wind. */
const SHORT_COUNTRY = /(?<!\p{L})(?:[Ởở]|[Tt]ại|[Nn]ước)\s+(?:Mỹ|Lào|Anh|Đức|Pháp|Ý|Nga|Áo|Séc|Úc)(?!\p{L}|\s+\p{Lu})/u;

/** Whether `text` names a metro, another railway line or a place abroad. */
export const namesOtherLine = (text: string): boolean => OTHER_LINE.test(lower(text)) || SHORT_COUNTRY.test(cleanText(text));
