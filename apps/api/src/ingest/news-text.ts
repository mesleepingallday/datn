/** Reading Vietnamese news text: quotes, the sentences around them, and whole-phrase tests. */

/** The letters of passenger train codes, for finding a code in a text. */
export const TRAIN_PREFIXES = ['SE', 'TN', 'SP', 'SPT', 'SNT', 'SQN', 'NA', 'QB', 'LP', 'HP', 'HĐ', 'HQ', 'PL'];

/** One form for dash and quote mark variants, for Ð (U+00D0) and Đ, and for Unicode composition. Keeps spacing. */
const fold = (s: string): string =>
  s
    .normalize('NFC')
    .replace(/\u00d0/g, 'Đ')
    .replace(/\u00f0/g, 'đ')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/[“”„‟«»]/g, '"')
    .replace(/[‘’‚‛]/g, "'");

/** One form for texts that differ only in spacing, dashes, quote marks or Unicode composition. */
export const cleanText = (s: string): string => fold(s).replace(/\s+/g, ' ').trim();

/** The two accepted places of the tone mark: "hoà" and "hòa", "thuỷ" and "thủy". */
const TONES: Record<string, string> = Object.fromEntries(
  ['òa oà', 'óa oá', 'ỏa oả', 'õa oã', 'ọa oạ', 'òe oè', 'óe oé', 'ỏe oẻ', 'õe oẽ', 'ọe oẹ', 'ùy uỳ', 'úy uý', 'ủy uỷ', 'ũy uỹ', 'ụy uỵ'].map(
    (pair) => pair.split(' ') as [string, string],
  ),
);
export const oneTone = (s: string): string => s.replace(/[òóỏõọ][ae]|[ùúủũụ]y/g, (pair) => TONES[pair] ?? pair);

/** Lower case with accents kept: "chữa" is not "chưa", and "SE" is not "sẽ". Positions do not move. */
export const lowerVi = (s: string): string => oneTone(s.toLowerCase());

/** Matches any of `parts` (regular expression sources) as whole words in a `lowerVi` text. */
export const phrase = (...parts: string[]): RegExp => new RegExp(`(?<![\\p{L}\\d])(?:${oneTone(parts.join('|'))})(?![\\p{L}\\d])`, 'u');

/** A quote inside its full sentence: `text.slice(start, end)`. */
export type Passage = { text: string; start: number; end: number };

/** A dot after one of these does not end a sentence: "TP. HCM", "P. An Cựu". */
const ABBREVIATION = /(?:^|[\s("])(?:TP|Tp|TX|TT|TS|ThS|GS|PGS|BS|KS|Km|km|St|Mr|Mrs|\p{Lu})\.$/u;
const SENTENCE_GAP = /\n|(?<=[.!?…]["')\]]*) (?=["'([-]*\s?[\p{Lu}\d])/gu;

/** Positions of the gaps between sentences. A dot inside a number, date or abbreviation makes none. */
function sentenceGaps(text: string): number[] {
  return [...text.matchAll(SENTENCE_GAP)]
    .map((m) => m.index)
    .filter((at) => text[at] === '\n' || !ABBREVIATION.test(text.slice(Math.max(0, at - 6), at)));
}

/**
 * Every place where `article` has `quote` word for word, with the full sentence
 * around it. Only spacing, dash and quote mark variants may differ. A quote cut
 * inside a word or a number does not count: "Km 76" is not what "Km 765+200" says.
 */
export function passagesOf(quote: string, article: string): Passage[] {
  const q = cleanText(quote);
  if (!q) return [];
  const text = fold(article).replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
  const gaps = sentenceGaps(text);
  const pattern = new RegExp(q.split(' ').map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('\\s'), 'gu');
  return [...text.matchAll(pattern)].flatMap((m) => {
    const from = m.index;
    const to = from + m[0].length;
    const before = text.slice(Math.max(0, from - 1), from);
    const after = text.slice(to, to + 5);
    const cutBefore = /^[\p{L}\d]/u.test(q) && /[\p{L}\d]/u.test(before);
    const cutAfter = (/[\p{L}\d]$/u.test(q) && /^[\p{L}\d]/u.test(after)) || (/\d$/.test(q) && /^(?:[.,]|\s*\+\s*)\d/.test(after));
    if (cutBefore || cutAfter) return [];
    const start = (gaps.findLast((g) => g < from) ?? -1) + 1;
    const end = gaps.find((g) => g >= to) ?? text.length;
    return [{ text: text.slice(start, end).replaceAll('\n', ' '), start: from - start, end: to - start }];
  });
}
