import { addDays, isValidLocalDate, toInstant, vnToday, type LocalDate } from '@vr/core';
import { cleanText, lowerVi, oneTone, phrase, TRAIN_PREFIXES, type Passage } from './news-text';

/** What sentences of a news article claim, judged by their words. Accents count. */

const lower = (s: string): string => lowerVi(cleanText(s));

// ---- the line is open again ----

const REOPENED =
  'thông (?:tuyến|đường|tàu|suốt|trở lại)|chạy (?:trở )?lại(?! ga)|(?:hoạt động|lưu thông|khai thác) trở lại|hoạt động bình thường|chạy bình thường|khôi phục';
const REGULAR = phrase('(?:chạy|tàu|hoạt động|khai thác|lưu thông|lại) bình thường');
const CLOSED_AGAIN = 'lại (?:bị )?(?:sạt|tê liệt|tắc|ách tắc|ngập|sập|hỏng|gián đoạn)';
const NOT_OPEN = phrase(
  'chưa', 'không thể', 'nhưng', 'quốc lộ', 'ql ?\\d+\\p{L}?', 'tỉnh lộ', 'cao tốc', 'đường bộ', 'điện lưới', CLOSED_AGAIN,
  'vẫn', 'còn', 'dự kiến', 'sẽ', 'nếu', 'một phần', '(?:1|một) trong',
  'một chiều', 'mục tiêu', 'hiện trường', 'tiếp tục bị', 'đang được', 'chờ',
);
const TITLE_NOT_OPEN = phrase('chưa', 'không thể', CLOSED_AGAIN, 'dự kiến', 'sẽ', 'nếu');
/** "Mai thông tuyến"; "Hoàng Mai" is a place. */
const TOMORROW_ALONE = /(?<!\p{L})mai(?!\p{L})|^["'(\s-]*Mai\s/u;

/**
 * The reopening in a clause. Told as done: "đã thông tuyến", or "đã thông" with
 * a time right after it. Told without "đã" it needs its time or the length of the closure.
 */
const DONE = phrase(`(?:đã|vừa)(?: được| chính thức| hoàn toàn)* (?:${REOPENED})`);
const DONE_AT = phrase('(?:đã|vừa)(?: được| chính thức| hoàn toàn)* thông(?! (?:tuyến|đường|tàu|suốt|trở lại))');
const OPENS = phrase('(?:(?:được|chính thức) )*(?:thông (?:tuyến|suốt|trở lại)|(?:hoạt động|lưu thông|khai thác) trở lại)');

const SOME = '(?:\\d+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|vài|mấy|nhiều)';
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
/** "Sáng nay", "chiều tối ngày 21/4", "ngày 21/4", "hôm qua". */
const DAY_TIME =
  `(?:(?:rạng )?${PART}(?: sớm| ${PART})?(?: (?:nay|qua|cùng ngày))?(?: \\(?(?:${DATE})\\)?)?|hôm (?:nay|qua)|${DATE})(?![\\p{L}\\d/-])`;
const AT = '(?:(?:lúc|vào|từ|hồi|trong|khoảng|tầm|ngay) )*';
const TIME = `${AT}(?:(?:${DAY_TIME}) ${AT})?(?:${CLOCK}|${DAY_TIME})`;
const HAS_CLOCK = new RegExp(`(?<![\\d+.,/:-])${CLOCK}`, 'u');
/** "Sau hơn một ngày", "sau 2 giờ"; not "sau 2 giờ chiều". */
const LENGTH =
  `sau (?:(?:hơn|gần|khoảng|chừng|trên|tầm|đúng|chỉ) )*(?:${SOME}|nửa) ?(?:giờ|tiếng|phút|ngày|đêm|tuần|h)(?: (?:đêm|rưỡi|đồng hồ))?(?: ?\\d{1,2} phút)?` +
  `(?![\\p{L}\\d])(?! (?:${PART}|nay|này|ngày|hôm|cùng ngày|thứ|trước|sau|\\d))`;
const LENGTHS = new RegExp(`(?<!\\p{L})${LENGTH}`, 'gu');
const WORK = phrase('khắc phục', 'xử lý', 'sửa', 'sửa chữa', 'nỗ lực', 'khẩn trương', 'tập trung', 'cứu hộ', 'thi công');
const TIME_FIRST = new RegExp(`^(?:(?:đến|tới) )?(?:${TIME})(?: |$)`, 'u');
const TIME_LAST = new RegExp(`(?:^| )(?:${TIME})$`, 'u');
const LENGTH_FIRST = new RegExp(`^(?:chỉ )?${LENGTH}`, 'u');
const SINCE_EVENT = /^sau (?:khi|vụ|sự cố|trận|đợt|cơn|tai nạn|mưa|bão|lũ|sạt lở)(?!\p{L})/u;

const wordSet = (words: string): Set<string> => new Set(words.split(' ').map(lowerVi));
/** The words that may stand beside names in a place of the line. */
const PLACE_WORDS = wordSet(
  'toàn bộ cả các hai những tuyến đoạn đường sắt ray khu gian hầm cầu đèo ga núi sông qua từ đến giữa và ở tại thuộc trên địa bàn phận khu vực vị trí ' +
    'tỉnh thành phố tp tp. huyện quận xã phường thị trấn miền trung bắc nam - km lý trình này',
);
/** The words that may tell of the closure and its repair. None of them can limit or undo a reopening. */
const EVENT_WORDS = new Set([
  ...PLACE_WORDS,
  ...wordSet(
    'bị do vì bởi sau khi vụ sự cố tai nạn trận đợt cơn mưa lớn lũ bão ngập nước đất đá bùn cây xanh đổ rơi lăn xuống sạt lở sụt lún trật bánh lật va chạm đâm tông ' +
      'cháy tê liệt gián đoạn ách tắc nghẽn phong tỏa tàu hàng khách xe tải ô tô toa đầu máy điểm khắc phục xử lý sửa chữa dọn dẹp giải quyết xong hoàn đã được ' +
      'đắp đê bao đơn vị lực lượng chức năng công nhân ngành khẩn trương nỗ lực tập trung thi công cứu hộ liên tục lúc sáng trưa chiều tối đêm ngày hôm qua nay giờ phút',
  ),
]);
/** What the workers handle: "dùng máy cưa cắt cây", "dọn đất đá". */
const REPAIR_WORDS = new Set([...EVENT_WORDS, ...wordSet('máy cưa xúc cẩu kích cắt gãy hư hỏng khỏi thân cành khối m³')]);

/**
 * Whether `raw` holds only `words`, names and numbers. Any verb outside the
 * list ("xin", "hẹn", "lo") could turn the sense. In a text all in capitals, names cannot be told.
 */
function hasOnly(raw: string, words: Set<string>): boolean {
  if (/\p{Lu}{2}/u.test(raw) && !/\p{Ll}/u.test(raw)) return false;
  return raw
    .split(/[\s(),]+/)
    .every((w) => w === '' || words.has(lowerVi(w)) || /^(?:\p{Lu}\p{Ll}*|(?:TP\.)?\p{Lu}{2,3}\.?|(?:[Kk]m)?\d[\d+.]*)(?:-\p{Lu}\p{Ll}*)?$/u.test(w));
}

/** Where a clause ends. "Xã Đức Liên, huyện Vũ Quang" is one; "ông Nam cho biết đường sắt ..." and "... và các tàu chạy ..." are two. */
const CLAUSE_END = new RegExp(
  ';|,(?!\\d)(?! (?:xã|phường|thị trấn|thị xã|huyện|quận|tỉnh|thành phố|tp)(?!\\p{L}))|(?<= cho (?:biết|hay)) ' +
    '| và (?=(?:các )?(?:đoàn )?tàu (?:này )?(?:đã )?(?:tiếp tục )?(?:chạy|lưu thông|hoạt động)(?!\\p{L}))',
  'iu',
);
const clausesOf = (s: string): string[] => s.split(CLAUSE_END).map((clause) => clause.trim());

/** The parts of the day by the hour they start. "Tối nay" or "tối 22/12" said at noon of that day is still to come. */
const STARTS: Record<string, number> = { trưa: 11, chiều: 12, tối: 18, đêm: 21, khuya: 21 };
const PART_OF_DAY = new RegExp(`(?<!\\p{L})(${PART}) (?:nay|\\(?(${DATE}))(?![\\p{L}\\d/-])`, 'gu');

/** The hour on the 24-hour clock: "9h tối" is 21. */
function hourOf(hour: number, part: string | undefined): number {
  if (hour >= 12) return part === 'đêm' && hour === 12 ? 24 : hour;
  const isLate = part === 'chiều' || part === 'tối' || (part === 'trưa' && hour < 4) || ((part === 'đêm' || part === 'khuya') && hour > 5);
  return isLate ? hour + 12 : hour;
}

/** The day in a match of `DATE`. */
const dayNamed = (date: string, today: LocalDate): LocalDate | undefined => daysIn(`ngày ${date.replace(/^(?:ngày|hôm) /, '')}`, today)[0];

/** Whether `s` names a time or a day that is later than `asOf`, or that cannot be told from one. */
function namesLater(s: string, asOf: Date): boolean {
  const today = vnToday(asOf);
  if (daysIn(s, today).some((day) => day > today)) return true;
  const isToCome = ([, part, date]: RegExpMatchArray): boolean => {
    const isToday = date === undefined || dayNamed(date, today) === today;
    return isToday && toInstant(today, 0, (STARTS[part!] ?? 0) * 60) > asOf;
  };
  if ([...s.matchAll(PART_OF_DAY)].some(isToCome)) return true;
  // "Sau 18 giờ" can also mean "after 18:00", unless more words say that it is a length.
  const rest = s.replace(LENGTHS, (whole, at: number) => {
    const next = clausesOf(s.slice(at + whole.length))[0]!;
    return /hơn|gần/.test(whole) || WORK.test(next) || DISRUPTION.test(next) ? ' '.repeat(whole.length) : whole;
  });
  return [...rest.matchAll(CLOCKS)].some((m) => {
    if (UNKNOWN_DAY.test(rest.slice(m.index + m[0].length).trimStart())) return true;
    const { hour, min, min2, part, day } = m.groups!;
    // "Tối qua lúc 22h": the day may also stand before the time.
    const isYesterday = day === 'qua' || day === 'hôm qua' || (!day && new RegExp(`(?:${PART}|hôm) qua,? ${AT}$`, 'u').test(rest.slice(0, m.index)));
    const date = isYesterday ? addDays(today, -1) : /\d/.test(day ?? '') ? dayNamed(day!, today) : today;
    return !date || toInstant(date, 0, hourOf(Number(hour), part) * 60 + Number(min ?? min2 ?? 0)) > asOf;
  });
}

type Opening = { isDone: boolean; isRegular: boolean; before: string; after: string };

/** The reopening told in `raw`, one clause, with the words around it. */
function openingOf(raw: string): Opening | null {
  const s = lowerVi(raw);
  const cut = (m: RegExpExecArray, isDone: boolean): Opening => ({ isDone, isRegular: REGULAR.test(s), before: raw.slice(0, m.index).trim(), after: raw.slice(m.index + m[0].length).trim() });
  const done = DONE.exec(s);
  if (done) return cut(done, true);
  const at = DONE_AT.exec(s);
  if (at && TIME_FIRST.test(s.slice(at.index + at[0].length).trim())) return cut(at, true);
  const opens = OPENS.exec(s);
  return opens && cut(opens, false);
}

/** The railway itself, or its trains: "tuyến" alone may be a road, and "tàu chở khách" a ship. */
const TRACK = '(?:đường sắt|đường ray|khu gian)';
const TRACK_SUBJECT = new RegExp(`^(?:(?:toàn(?: bộ)?|cả|các|hai|những) )?(?:(?:tuyến|đoạn|hầm|cầu|hoạt động|giao thông|của|trên) )*${TRACK}(?!\\p{L})`, 'u');
/** One train that goes on does not show that the line is open. "Tàu đã chạy bình thường" is of all trains, "tàu đã chạy lại" may be of one. */
const TRAINS = /^(?:các|những) (?:đoàn )?tàu(?!\p{L})/u;
const ANY_TRAIN = /^tàu(?!\p{L})/u;
/** "SE1", "SE 1", "tàu 7", "tàu này"; a km is no train. */
const CERTAIN_TRAINS = /(?<![Kk][Mm] ?|[\d+.,])\d{1,3}(?![\d+.,])|(?<!\p{L})này(?!\p{L})/u;
const WORKERS =
  '(?:(?:các|nhiều|hàng chục|hàng trăm|\\d+) )?(?:đơn vị|lực lượng|công nhân|cảnh sát|nhân viên|kỹ sư|cán bộ|đội|ngành)(?: (?:chức năng|cứu hộ|cứu nạn|sửa chữa|đường sắt))*';
const WORKERS_ONLY = new RegExp(`^${WORKERS}$`, 'u');
/** "Công nhân sau đó dọn đất đá": who did it, and work that is told, not planned. */
const REPAIRED = new RegExp(
  oneTone(`^${WORKERS}(?: (?:sau đó|đã|nhanh chóng|kịp thời))* (?:dùng|cắt|dọn|cẩu|di dời|khắc phục|xử lý|sửa|sửa chữa|giải tỏa|san gạt)(?!\\p{L})`),
  'u',
);
/** "Hiện trường được giải tỏa": the site is clear, told as done. */
const CLEARED = oneTone('(?:hiện trường|sự cố|đất đá|cây đổ|điểm sạt lở) (?:đã )?được (?:giải tỏa|dọn dẹp|thu dọn|dọn|xử lý|khắc phục)(?: xong)?');
const CLEARED_SITE = new RegExp(`(?<!\\p{L})${CLEARED}(?= giúp )`, 'u');
const HELPED = new RegExp(`^${CLEARED} giúp$`, 'u');

/** Whether what stands before the reopening is the railway as its subject, or (told as done) the workers who opened `after`. */
function isRailwaySubject(raw: string, { isDone, isRegular, after }: Opening): boolean {
  let subject = raw;
  const s = lowerVi(raw);
  if (isDone && (s === '' || WORKERS_ONLY.test(s))) return TRACK_AFTER.test(lowerVi(after));
  // "Đoạn đường sắt bị sạt lở được thông tuyến"
  const hit = s.search(/ bị /);
  if (hit !== -1) {
    if (!hasOnly(raw.slice(hit), EVENT_WORDS)) return false;
    subject = raw.slice(0, hit);
  }
  if (isDone && (TRAINS.test(s) || (isRegular && ANY_TRAIN.test(s)))) return !CERTAIN_TRAINS.test(subject) && hasOnly(subject, TRAIN_WORDS);
  return TRACK_SUBJECT.test(s) && hasOnly(subject, SUBJECT_WORDS);
}
const TRACK_AFTER = new RegExp(`^(?:tuyến |đoạn |giao thông |hoạt động )*${TRACK}(?!\\p{L})`, 'u');
const SUBJECT_WORDS = new Set([...PLACE_WORDS, ...wordSet('hoạt động giao thông của')]);
const TRAIN_WORDS = new Set([...PLACE_WORDS, ...wordSet('đoàn tàu thống nhất')]);

const AGAIN = /^(?:(?:trở lại|hoàn toàn|bình thường|này)(?: |$))+/u;
const FOR_ALL_TRAINS = /(?:^| )(?:để|cho) (?:các )?(?:đoàn )?tàu (?:tiếp tục (?:hành trình|chạy|lưu thông)|chạy qua|đi qua|lưu thông|qua)$/u;
const PLACE_AFTER = new RegExp(`^(?:tại|ở|qua|tuyến|đoạn|giao thông ${TRACK}|hoạt động ${TRACK}|${TRACK})(?!\\p{L})`, 'u');

/** Whether `raw` is the length of a closure and at most what caused it: not "sau 2 giờ là điều khó". */
function isClosureLength(raw: string): boolean {
  const length = LENGTH_FIRST.exec(lowerVi(raw));
  return length !== null && hasOnly(raw.slice(length[0].length), EVENT_WORDS);
}

/** What follows a reopening: again, a place, all trains, its time and the closure, in this order. Null when there is anything else. */
function readAfter(raw: string): { hasClock: boolean; hasLength: boolean } | null {
  const since = lowerVi(raw).search(/(?<!\p{L})sau /u);
  const closure = since === -1 ? '' : raw.slice(since);
  let rest = (since === -1 ? raw : raw.slice(0, since)).trim();
  const hasLength = isClosureLength(closure);
  if (closure !== '' && !hasLength && !(SINCE_EVENT.test(lowerVi(closure)) && hasOnly(closure, EVENT_WORDS))) return null;
  const time = TIME_LAST.exec(lowerVi(rest));
  if (time) rest = rest.slice(0, time.index).trim();
  const all = FOR_ALL_TRAINS.exec(lowerVi(rest));
  if (all) rest = rest.slice(0, all.index).trim();
  rest = rest.slice(AGAIN.exec(lowerVi(rest))?.[0].length ?? 0);
  if (rest !== '' && !(PLACE_AFTER.test(lowerVi(rest)) && hasOnly(rest, PLACE_WORDS))) return null;
  return { hasClock: time !== null && HAS_CLOCK.test(time[0]), hasLength };
}

const isOnlyTime = (s: string): boolean => TIME_FIRST.exec(s)?.[0].length === s.length;
const isRepair = (raw: string): boolean => {
  const own = raw.slice(TIME_FIRST.exec(lowerVi(raw))?.[0].length ?? 0);
  const work = REPAIRED.exec(lowerVi(own));
  return work !== null && hasOnly(own.slice(work[0].length), REPAIR_WORDS);
};
const SAYS = /^theo | (?:nói|cho biết|cho hay|xác nhận)$/u;
const PERSON = /^(?:[Ôô]ng|[Bb]à|[Aa]nh|[Cc]hị)(?: \p{Lu}\p{Ll}*)+$/u;
/** Who has to know: someone in office at the railway, an authority or a company, or that body itself. */
const AUTHORITY = phrase(
  '(?:phó )?(?:tổng )?giám đốc', '(?:phó )?cục trưởng', '(?:phó )?trưởng ga', '(?:phó )?chủ tịch', 'lãnh đạo', 'đại diện',
  '(?:tổng )?công ty', 'chi nhánh', 'xí nghiệp', 'trung tâm', 'cục', 'ngành đường sắt', 'ga', 'sở', 'bộ (?:xây dựng|giao thông)', 'ủy ban', 'ubnd', 'công an', 'cảnh sát', 'csgt',
);
/** The words of their titles and names. Any other ("hứa", "cam kết") could turn the sense. */
const AUTHORITY_WORDS = new Set([
  ...PLACE_WORDS,
  ...wordSet(
    'phó tổng giám đốc cục trưởng chủ tịch lãnh đạo đại diện của công ty cp cổ phần tnhh mtv chi nhánh xí nghiệp trung tâm ngành sở bộ ủy ban nhân dân ubnd an ' +
      'cảnh sát giao thông csgt vận tải khai thác quản lý điều hành xây dựng việt ông bà',
  ),
]);

/** Whether the clause `raw` only tells that a named person or an authority says it. */
function isSaidByKnown(raw: string): boolean {
  if (!SAYS.test(lowerVi(raw))) return false;
  const who = raw.replace(/^theo /iu, '').replace(/ (?:nói|cho biết|cho hay|xác nhận)$/iu, '');
  return PERSON.test(who) || (lowerVi(who).search(AUTHORITY) === 0 && hasOnly(who, AUTHORITY_WORDS));
}

/** Who said it, after the words: "ông Tùng nói". */
const SPEAKER = /^(?:theo )?(?:ông|bà|anh|chị)(?: \p{Lu}\p{Ll}*)+(?: (?:nói|cho biết|cho hay|chia sẻ|thông tin))?$/u;
const NOW_FIRST = /^(?:hiện(?! trường)(?: nay| tại)?|đến nay)(?: |$)/u;
const HARMLESS_BEFORE = /^(?:không có (?:thương vong|thiệt hại)|(?:nước|lũ|nước lũ) (?:đã )?rút$)/u;

/** Whether the clause `raw` may stand before a reopening: a time, a length, the repair, the place, or (told as done) who says it. */
function mayPrecede(raw: string, isDone: boolean): boolean {
  const s = lowerVi(raw);
  if (isOnlyTime(s) || s.replace(NOW_FIRST, '') === '' || isClosureLength(raw) || HARMLESS_BEFORE.test(s) || isRepair(raw)) return true;
  if (isDone && DEALT_WITH.test(s) && hasOnly(raw, EVENT_WORDS)) return true;
  if (/^(?:tại|ở) /.test(s) && hasOnly(raw, PLACE_WORDS)) return true;
  if (isDone && isSaidByKnown(raw)) return true;
  return (isDone ? /^sau khi / : SINCE_EVENT).test(s) && hasOnly(raw, EVENT_WORDS);
}

const HARMLESS_AFTER = [
  /^(?:đoàn )?tàu(?: \p{L}{2,3} ?\d{1,3})? là (?:đoàn )?tàu đầu tiên (?:đi qua|chạy qua|qua|lưu thông)$/u,
  /^(?:các )?(?:đoàn )?tàu (?:đã )?(?:chạy|đi|lưu thông|qua)(?: qua)?(?: với)?(?: tốc độ \d+ ?km\/(?:h|giờ))$/u,
  /^(?:các )?(?:đoàn )?tàu (?:này )?(?:đã )?(?:tiếp tục )?(?:chạy|hoạt động|lưu thông)(?: trở lại)? bình thường$/u,
];
const DEALT_WITH = /^(?:sự cố|vụ|điểm)(?: .*)? (?:đã )?được (?:khắc phục|xử lý|giải quyết)(?: xong| hoàn toàn)?$/u;

/** "Sau 5 giờ tê liệt"; "sau 2 giờ đá rơi" may be what came next. */
const LENGTH_OF_CLOSURE = new RegExp(oneTone(`^${LENGTH}(?:$| (?:bị )?(?:tê liệt|gián đoạn|ách tắc|tắc nghẽn|phong tỏa)(?!\\p{L})| ${WORK.source})`), 'u');

/** Whether the clause `raw` may stand after a reopening. Any other may limit it, or tell that the line was closed again. */
function mayFollow(raw: string): boolean {
  const s = lowerVi(raw);
  if (HARMLESS_AFTER.some((words) => words.test(s)) || SPEAKER.test(raw) || (LENGTH_OF_CLOSURE.test(s) && isClosureLength(raw))) return true;
  return ((DEALT_WITH.test(s) && / đã được /.test(s)) || SINCE_EVENT.test(s) || /^khắc phục xong /.test(s)) && hasOnly(raw, EVENT_WORDS);
}

/** `sentence` as clean text, without quotation marks and what closes it. */
const withoutMarks = (sentence: string): string => cleanText(sentence).replaceAll('"', '').replace(/[\s.!…')\]]+$/, '');

/**
 * Whether `sentence` says that trains pass again. Every part of it has to be of
 * a known form, and no time in it later than `asOf`, when the article was
 * published. A wrong "open" does the most harm, so an unclear sentence does not count.
 */
export function saysReopened(sentence: string, title: string, regular: boolean, asOf: Date): boolean {
  const raw = withoutMarks(sentence);
  const s = lowerVi(raw);
  if (/[?%]/.test(s) || NOT_OPEN.test(s.replace(CLEARED_SITE, '')) || TITLE_NOT_OPEN.test(lower(title)) || TOMORROW_ALONE.test(raw) || namesLater(s, asOf)) return false;

  const clauses = clausesOf(raw);
  const i = clauses.findIndex((clause) => openingOf(clause) !== null);
  if (i === -1) return false;
  const opening = openingOf(clauses[i]!)!;
  const earlier = clauses.slice(0, i);
  const later = clauses.slice(i + 1);
  const { isDone } = opening;
  const before = opening.before.slice(NOW_FIRST.exec(lowerVi(opening.before))?.[0].length ?? 0);
  if (regular && !REGULAR.test(lowerVi([clauses[i], ...later].join(', ')))) return false;
  if (!earlier.every((clause) => mayPrecede(clause, isDone)) || !later.every(mayFollow)) return false;
  const after = readAfter(opening.after);
  if (!after) return false;

  const time = (TIME_FIRST.exec(lowerVi(before)) ?? LENGTH_FIRST.exec(lowerVi(before)))?.[0] ?? '';
  let subject = before.slice(time.length).trim();
  const middle = TIME_LAST.exec(lowerVi(subject)); // "đường sắt sáng nay đã thông tuyến"
  if (middle) subject = subject.slice(0, middle.index).trim();
  if (isDone) return isRailwaySubject(subject, opening);

  const isTimed = after.hasClock || after.hasLength;
  // "Công nhân cắt cây, thông tuyến đường sắt sau 2 giờ"
  if (before === '') return isTimed && earlier.some(isRepair) && TRACK_AFTER.test(lowerVi(opening.after));
  const isTimedBefore = [`${time}${middle?.[0] ?? ''}`, ...earlier].some((clause) => {
    const text = lowerVi(clause).trim();
    return (HAS_CLOCK.test(text) && isOnlyTime(text)) || LENGTH_FIRST.test(text);
  });
  if (!isTimed && !isTimedBefore) return false;
  // "Sau ba tiếng, hiện trường được giải tỏa giúp thông tuyến đường sắt"
  return HELPED.test(lowerVi(subject)) ? TRACK_AFTER.test(lowerVi(opening.after)) : isRailwaySubject(subject, opening);
}

/** `sentence` without the clauses that only tell who says it: "Trưởng ga Diêu Trì cho biết". */
export const withoutSpeaker = (sentence: string): string =>
  clausesOf(withoutMarks(sentence)).filter((clause) => !isSaidByKnown(clause) && !SPEAKER.test(clause)).join(', ');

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

/** Whether `text` names a disruption. */
export const namesEvent = (text: string): boolean => DISRUPTION.test(lower(text));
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
const NOT_A_FACT = phrase('nếu', 'có thể', 'khi có', 'trường hợp', 'chống', 'phòng (?:tránh|ngừa)', '(?:để|nhằm|tránh) (?:tránh|ngăn|bị)', 'ngăn');
/** When something happened: a part of a day, a day or a time. */
const HAPPENED_AT = new RegExp(`(?<![\\p{L}\\d+.,/:-])(?:${CLOCK}|${DAY_TIME}|${PART})(?![\\p{L}\\d])`, 'u');
/** A project, or what happens again and again. */
const NO_EVENT = phrase('dự án', 'gói thầu', 'mỗi (?:mùa|năm|khi|lần|đợt|trận)', '(?:hằng|hàng) năm', '(?:thường|thường xuyên|hay) (?:bị |xảy ra |có )?');

/** Whether the disruption in `text` is one of a project or one that comes again and again, not an event. */
export function isNoEvent(text: string): boolean {
  const s = lower(text);
  const at = s.search(DISRUPTION);
  return at !== -1 && NO_EVENT.test(s.slice(0, at));
}

/** Whether `text` states a disruption as a fact: it gives a time, and nothing before the disruption makes it a forecast or a condition. */
export function statesDisruption(text: string): boolean {
  const at = lower(text).search(DISRUPTION);
  return at !== -1 && HAPPENED_AT.test(lower(text)) && !NOT_A_FACT.test(lower(text)) && ![...lower(text).matchAll(FORECAST)].some((m) => m.index < at);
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
    '|(?:ngày|sáng|trưa|chiều|tối|đêm|khuya|nay|qua|hôm)\\s*\\(?(\\d{1,2})-(\\d{1,2})(?!\\s*(?:giờ|tiếng|phút|ngày|h)(?!\\p{L}))' +
    '|ngày\\s+(\\d{1,2})\\s+tháng\\s+(\\d{1,2}))(?![\\d/-])',
  'gu',
);
/** "2-3 toa tàu", "mỗi ngày 8-10 đoàn tàu": a number, not a day. A range goes up, and not far. Right after "sáng", "ngày" and the like it is a day: "sáng 10-12 đoàn tàu ...". */
const COUNTED = /(?<![\d/-])(?<!(?<!\p{L})(?:ngày|sáng|trưa|chiều|tối|đêm|khuya|hôm)\s*\(?)(\d{1,2})-(\d{1,2})(?=\s*(?:đoàn|chuyến|toa|người|lần|điểm|vị trí|m|km|mét|khối|tấn|tảng|cây)(?!\p{L}))/gu;
const EACH_DAY = /(?<=(?<!\p{L})(?:mỗi|một|từng|hằng|hàng) (?:ngày|sáng|trưa|chiều|tối|đêm)\s+)\d{1,2}-\d{1,2}(?![\d/-])/gu;
const MAX_RANGE = 5;
/** `s` with such ranges blanked. Positions do not move. */
const withoutRanges = (s: string): string =>
  s
    .replace(EACH_DAY, (whole) => ' '.repeat(whole.length))
    .replace(COUNTED, (whole, a: string, b: string) => (Number(a) < Number(b) && Number(b) - Number(a) <= MAX_RANGE ? ' '.repeat(whole.length) : whole));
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
  const short = [...withoutRanges(s.replace(FULL_DATE, ' ')).matchAll(DAY_MONTH)].map((m) => dayMonth(m.slice(1), today));
  return [...full, ...short].filter((day) => day !== null);
}

const NEAR_DAY = new RegExp(phrase('(?:hôm|sáng|trưa|chiều|tối|đêm|khuya) (nay|qua)').source, 'gu');

/**
 * Whether `sentence` dates the reopening today or yesterday: in its clause, or
 * in the one before when that tells of no disruption ("Ngày 21/4, hầm đã thông").
 */
export function namesReopeningDay(sentence: string, today: LocalDate): boolean {
  const clauses = clausesOf(lower(sentence));
  const i = clauses.findIndex((clause) => openingOf(clause) !== null);
  if (i === -1) return false;
  const previous = clauses[i - 1] ?? '';
  const text = `${DISRUPTION.test(previous) ? '' : previous} ${clauses[i]}`;
  const yesterday = addDays(today, -1);
  const days = [...daysIn(text, today), ...[...text.matchAll(NEAR_DAY)].map((m) => (m[1] === 'nay' ? today : yesterday))];
  return days.length > 0 && days.every((day) => day === today || day === yesterday);
}

const ANY_DATE = new RegExp(`(?<![\\d/.,+-])${DATE}(?![\\d/-])`, 'gu');

/** The earliest day that `text` names, by number or as "tối qua". An article with only a date may be from before that date, so then not by "tối qua" alone. */
export function earliestDay(text: string, today: LocalDate, dateOnly: boolean): LocalDate | null {
  const s = withoutRanges(lower(text));
  const byNumber = [...daysIn(s, today), ...(s.match(ANY_DATE) ?? []).flatMap((date) => dayNamed(date, today) ?? [])];
  const near = [...s.matchAll(NEAR_DAY)].map((m) => (m[1] === 'nay' ? today : addDays(today, -1)));
  return dateOnly && byNumber.length === 0 ? null : ([...byNumber, ...near].sort()[0] ?? null);
}

/** The event before a reopening: "sau khi bị sạt lở tối qua". */
const SINCE = /(?<!\p{L})sau (?:khi|vụ|sự cố|trận|đợt|cơn|tai nạn|mưa|bão|lũ|sạt lở)(?!\p{L}).*$/u;
const IS_SAID = / (?:nói|cho biết|cho hay|xác nhận)$/u;
const FIXED = phrase('khắc phục', 'xử lý', 'sửa', 'dọn', 'giải tỏa', 'giải quyết', 'xong', 'hoàn', 'cứu hộ', 'thi công');

/**
 * The day on which trains passed again by `sentence`, else `eventDay`. Of several
 * days the earliest, but not that of the event itself. The day on which someone
 * says it ("Sáng 22/12, ông Nam cho biết ...") is only the latest that it can be.
 */
export function reopeningDay(sentence: string, eventDay: LocalDate | null, today: LocalDate, dateOnly: boolean): LocalDate | null {
  const withoutEvent = (clause: string) => clause.replace(SINCE, (part) => (DISRUPTION.test(part) && !FIXED.test(part) ? '' : part));
  const clauses = clausesOf(lower(sentence)).map(withoutEvent);
  const day = earliestDay(clauses.join(', '), today, dateOnly);
  if (day === null || !clauses.some((clause) => IS_SAID.test(clause))) return day ?? eventDay;
  const own = earliestDay(clauses.find((clause) => openingOf(clause) !== null) ?? '', today, dateOnly);
  return own ?? (eventDay !== null && eventDay < day ? eventDay : eventDay && day);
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
  const s = withoutRanges(lower(text));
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
