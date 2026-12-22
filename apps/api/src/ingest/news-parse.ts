import { normalizeVi } from '@vr/core';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { HTMLElement, parse } from 'node-html-parser';

/** Pure readers of public news pages. Everything they get is untrusted. */

export type NewsEntry = { url: string; title: string; summary: string; publishedAt: Date | null };

const MAX_TEXT = 8000;

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

// ---- dates ----

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** `Tue, 22 Dec 2026 11:55:20 +0700` */
const RFC_DATE = /^(?:[a-z]{3},\s*)?(\d{1,2}) ([a-z]{3}) (\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))? (?:([+-])(\d{2})(\d{2})|gmt|utc)$/i;
/** `12/22/2026 3:34:00 PM`, no zone: Vietnam time. `\s` also takes the narrow space before PM. */
const US_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*([ap]m)$/i;
const VN_OFFSET_MIN = 7 * 60;

/** The instant of a local time at an offset, or null when no such date or time exists. */
function instant(y: number, month: number, d: number, h: number, min: number, s: number, offsetMin: number): Date | null {
  const local = new Date(Date.UTC(y, month - 1, d, h, min, s));
  const exists = local.getUTCMonth() === month - 1 && local.getUTCDate() === d && h < 24 && min < 60 && s < 60;
  return exists ? new Date(local.getTime() - offsetMin * 60_000) : null;
}

export function parsePubDate(s: string): Date | null {
  const text = s.trim();
  const rfc = RFC_DATE.exec(text);
  if (rfc) {
    const [, d, mon, y, h, min, sec = '0', sign, oh = '0', om = '0'] = rfc;
    const offset = (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om));
    return instant(Number(y), MONTHS.indexOf(mon!.toLowerCase()) + 1, Number(d), Number(h), Number(min), Number(sec), offset);
  }
  const us = US_DATE.exec(text);
  if (!us) return null;
  const [, month, d, y, h12, min, sec, half] = us;
  const h = Number(h12);
  if (h < 1 || h > 12) return null;
  const hour = (h % 12) + (half!.toLowerCase() === 'pm' ? 12 : 0);
  return instant(Number(y), Number(month), Number(d), hour, Number(min), Number(sec), VN_OFFSET_MIN);
}

// ---- RSS ----

// No entity is expanded here: `plain` decodes the standard ones afterwards, once.
const xml = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  processEntities: false,
  isArray: (name) => name === 'item',
});

const decode = (s: string) => parse(s).text;
const TAG = /<\/?[a-z!][^>]*>/i;
const BREAKING_TAG = /<\/?(?:p|br|div|li|ul|ol|h\d|table|tr|td)\b[^>]*>/gi;

/** Text of a title or description, which may hold HTML, raw (CDATA) or escaped. */
function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  const strip = (s: string) => decode(s.replace(BREAKING_TAG, ' ').replace(new RegExp(TAG, 'gi'), ''));
  const once = strip(value);
  // Escaped HTML only becomes tags after the first decoding.
  return collapse(TAG.test(once) ? strip(once) : once);
}

/** The url without its fragment and tracking parameters; null when it is not a url. */
function cleanUrl(link: string, base?: string): URL | null {
  if (!URL.canParse(link, base)) return null;
  const url = new URL(link, base);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key);
  return url;
}

type Item = { title?: unknown; description?: unknown; link?: unknown; pubDate?: unknown };

/** Throws when the text is not an RSS feed, so the caller can record the source as failing. */
export function parseRss(source: string): NewsEntry[] {
  // A feed needs no DTD, and declared entities are how XML is made to blow up.
  if (/<!(DOCTYPE|ENTITY)/i.test(source)) throw new Error('RSS: document type declarations are not accepted');
  const valid = XMLValidator.validate(source);
  if (valid !== true) throw new Error(`RSS: malformed XML, ${valid.err.msg} (line ${valid.err.line})`);
  const doc = xml.parse(source) as { rss?: { channel?: { item?: Item[] } | '' } };
  const channel = doc.rss?.channel;
  if (channel === undefined) throw new Error('RSS: no <rss><channel> in the document');

  const entries = new Map<string, NewsEntry>();
  for (const item of (channel && channel.item) || []) {
    const title = plain(item.title);
    const link = typeof item.link === 'string' ? cleanUrl(decode(item.link).trim()) : null;
    if (!title || link?.protocol !== 'https:' || entries.has(link.href)) continue;
    const publishedAt = typeof item.pubDate === 'string' ? parsePubDate(decode(item.pubDate)) : null;
    entries.set(link.href, { url: link.href, title, summary: plain(item.description), publishedAt });
  }
  return [...entries.values()];
}

// ---- vr.com.vn home page ----

const VR = 'https://vr.com.vn';

/** A link holds either a whole card (heading, lead, date), only a title, or only a picture. */
export function parseVrHome(html: string): NewsEntry[] {
  const found = new Map<string, { title: string; fromHeading: boolean }>();
  for (const a of parse(html).querySelectorAll('a[href]')) {
    const url = cleanUrl(a.getAttribute('href')!, VR);
    if (!url || !['vr.com.vn', 'www.vr.com.vn'].includes(url.hostname) || !/^\/tin-tuc\/./.test(url.pathname)) continue;
    const href = VR + url.pathname + url.search;
    const heading = collapse(a.querySelector('h1,h2,h3,h4')?.text ?? '');
    const title = heading || collapse(a.structuredText);
    const known = found.get(href);
    if (title && (!known || (heading && !known.fromHeading))) found.set(href, { title, fromHeading: !!heading });
  }
  return [...found].map(([url, { title }]) => ({ url, title, summary: '', publishedAt: null }));
}

// ---- article page ----

const NOISE = 'script,style,noscript,template,nav,footer,aside,figure,figcaption,form';
const CONTAINERS = 'article,[itemprop="articleBody"],.detail-content,.fck_detail,.entry-content,.article-content';

const paragraphs = (el: HTMLElement) => el.querySelectorAll('p,h2,h3');
const textLength = (ps: HTMLElement[]) => ps.reduce((n, p) => n + collapse(p.text).length, 0);
const longest = (groups: HTMLElement[][]) =>
  groups.reduce<HTMLElement[]>((best, g) => (textLength(g) > textLength(best) ? g : best), []);

/** The paragraphs of the fullest known content container, else of the parent with the most text in `<p>`. */
function bodyOf(root: HTMLElement): { container: HTMLElement | null; body: HTMLElement[] } {
  let body = longest(root.querySelectorAll(CONTAINERS).map(paragraphs));
  if (!textLength(body)) {
    const byParent = new Map<HTMLElement, HTMLElement[]>();
    for (const p of root.querySelectorAll('p')) byParent.set(p.parentNode!, [...(byParent.get(p.parentNode!) ?? []), p]);
    body = longest([...byParent.values()]);
  }
  return { container: body[0]?.parentNode ?? null, body };
}

const DATE = String.raw`(?<!\d)(\d{1,2})([/-])(\d{1,2})\2(\d{4})(?!\d)`;
/** An element that only says when: a date, maybe with a time. */
const DATE_LINE = new RegExp(String.raw`^${DATE}(?:[ ,|-]+\d{1,2}:\d{2}(?: ?GMT ?\+ ?\d)?)?$`, 'i');

/** The date printed by the headline: its own line if there is one, else the first date after the title. */
function dateNear(headline: HTMLElement | null, scope: HTMLElement): string | null {
  let match: RegExpExecArray | null = null;
  for (const el of scope.querySelectorAll('time,span,div,p')) {
    if ((match = DATE_LINE.exec(collapse(el.text)))) break;
  }
  if (!match) {
    const text = collapse(scope.structuredText);
    const start = headline ? Math.max(0, text.indexOf(collapse(headline.text))) : 0;
    match = new RegExp(DATE).exec(text.slice(start, start + 600));
  }
  if (!match) return null;
  const [, d, , m, y] = match;
  return `${d!.padStart(2, '0')}/${m!.padStart(2, '0')}/${y}`;
}

export function parseArticle(html: string): { text: string; date: string | null } {
  // A <br> carries no text of its own, so it would glue two words together.
  const root = parse(html.replace(/<br\s*\/?>/gi, ' '));
  for (const el of root.querySelectorAll(NOISE)) el.remove();

  const headline = root.querySelector('h1');
  const { container, body } = bodyOf(root);
  // Some outlets put the lead beside the headline, outside the content container.
  const lead = (headline?.parentNode?.childNodes ?? []).filter(
    (n): n is HTMLElement => n instanceof HTMLElement && ['p', 'h2'].includes(n.rawTagName?.toLowerCase()) && !body.includes(n),
  );
  const text = [...(body.length ? lead : []), ...body]
    .map((p) => collapse(p.text))
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_TEXT);
  const scope = headline?.parentNode ?? container;
  return { text, date: scope ? dateNear(headline, scope) : null };
}

// ---- recall filter ----

/** Kinds of `tàu` that do not run on rails. */
const NOT_A_TRAIN = String.raw`(?! (?:ca|thuy|bien|ngam|san bay|vu tru)\b)`;
const RAIL = new RegExp(
  String.raw`\b(?:duong sat|duong ray|trat banh|lai tau|toa tau|toa xe|tau (?:hoa|khach|hang)` +
    String.raw`|(?:doan|chuyen) tau${NOT_A_TRAIN}|(?:se|tn|sp|spt|snt|sqn|na|qb|lp|hp)\d{1,2})\b`,
);
/** `ga` is also gas and chicken without its tone, so it needs a second railway word. */
const STATION = /\bga\b/;
const STATION_CONTEXT = new RegExp(String.raw`\b(?:ray|toa|tau${NOT_A_TRAIN})\b`);

/** A cheap first filter that prefers letting doubtful items through; the gate decides later. */
export function isRailCandidate(e: Pick<NewsEntry, 'title' | 'summary'>): boolean {
  const text = collapse(normalizeVi(`${e.title}\n${e.summary}`));
  return RAIL.test(text) || (STATION.test(text) && STATION_CONTEXT.test(text));
}
