import { normalizeVi } from '@vr/core';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { HTMLElement, parse, TextNode } from 'node-html-parser';

/** Pure readers of public news pages. Everything they get is untrusted. */

export type NewsEntry = { url: string; title: string; summary: string; publishedAt: Date | null };

const MAX_TEXT = 8000;
/** A raw title or summary is cut here before any work on it. */
const MAX_FIELD = 20_000;
/**
 * This runs inside the API process and node-html-parser is quadratic on unclosed tags,
 * so markup is bounded before parsing. The largest real page seen has about 3,200 `<`.
 */
const MAX_TAGS = 8000;
const MAX_DEPTH = 500;

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

function assertBounded(source: string): void {
  let count = 0;
  for (let i = source.indexOf('<'); i >= 0; i = source.indexOf('<', i + 1)) {
    if (++count > MAX_TAGS) throw new Error('news page: too much markup');
  }
}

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
// `[^<>]` and not `[^>]`: a run of unclosed `<a` must not be rescanned from every `<`.
const TAG = /<\/?[a-z!][^<>]*>/i;
const BREAKING_TAG = /<\/?(?:p|br|div|li|ul|ol|h\d|table|tr|td)\b[^<>]*>/gi;

/** Text of a title or description, which may hold HTML, raw (CDATA) or escaped. */
function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  const strip = (s: string) => decode(s.replace(BREAKING_TAG, ' ').replace(new RegExp(TAG, 'gi'), ''));
  const once = strip(value.slice(0, MAX_FIELD));
  // Escaped HTML only becomes tags after the first decoding.
  return collapse(TAG.test(once) ? strip(once) : once);
}

/** Whether the document itself declares a DTD or an entity; quoted ones in CDATA or comments do not count. */
function declaresDtd(source: string): boolean {
  for (let i = source.indexOf('<'); i >= 0; i = source.indexOf('<', i + 1)) {
    const close = source.startsWith('<![CDATA[', i) ? ']]>' : source.startsWith('<!--', i) ? '-->' : source.startsWith('<?', i) ? '?>' : null;
    if (close) {
      const end = source.indexOf(close, i + 2);
      if (end < 0) return false; // unfinished: the validator rejects it
      i = end + close.length - 1;
    } else if (/^<!(?:DOCTYPE|ENTITY)/i.test(source.slice(i, i + 9))) return true;
  }
  return false;
}

/** The url without its fragment and tracking parameters; null when it is not a url. */
function cleanUrl(link: string, base?: string): URL | null {
  if (!URL.canParse(link, base)) return null;
  const url = new URL(link, base);
  url.hash = '';
  // Cut the string itself: editing `searchParams` would re-encode the parameters that stay.
  const query = url.search.slice(1).split('&');
  const kept = query.filter((part) => !part.startsWith('utm_'));
  if (kept.length < query.length) url.search = kept.join('&');
  return url;
}

type Item = { title?: unknown; description?: unknown; link?: unknown; pubDate?: unknown };

/** Throws when the text is not an RSS feed, so the caller can record the source as failing. */
export function parseRss(source: string): NewsEntry[] {
  assertBounded(source);
  // A feed needs no DTD, and declared entities are how XML is made to blow up.
  if (declaresDtd(source)) throw new Error('RSS: document type declarations are not accepted');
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

// ---- HTML trees ----

/** Elements under `from` in document order. The walk does not go inside one that is a `leaf`. */
function elements(from: HTMLElement, leaf: (el: HTMLElement) => boolean = () => false): HTMLElement[] {
  const out: HTMLElement[] = [];
  const stack = [from];
  while (stack.length) {
    const el = stack.pop()!;
    if (el !== from) {
      out.push(el);
      if (leaf(el)) continue;
    }
    for (let i = el.childNodes.length - 1; i >= 0; i--) {
      const child = el.childNodes[i];
      if (child instanceof HTMLElement) stack.push(child);
    }
  }
  return out;
}

const tagOf = (el: HTMLElement) => el.rawTagName?.toLowerCase() ?? '';

/** Parses a bounded page, and refuses a tree deep enough to overflow the recursive readers. */
function load(html: string): HTMLElement {
  assertBounded(html);
  // A <br> carries no text of its own, so it would glue two words together.
  const root = parse(html.replace(/<br\s*\/?>/gi, ' '));
  const stack: [HTMLElement, number][] = [[root, 0]];
  while (stack.length) {
    const [el, depth] = stack.pop()!;
    if (depth > MAX_DEPTH) throw new Error('news page: markup nested too deeply');
    for (const child of el.childNodes) if (child instanceof HTMLElement) stack.push([child, depth + 1]);
  }
  return root;
}

// ---- vr.com.vn home page ----

const VR = 'https://vr.com.vn';

/** A link holds either a whole card (heading, lead, date), only a title, or only a picture. */
export function parseVrHome(html: string): NewsEntry[] {
  const found = new Map<string, { title: string; fromHeading: boolean }>();
  // Links inside a link are not looked at, so no text is read twice.
  const isLink = (el: HTMLElement) => tagOf(el) === 'a';
  for (const a of elements(load(html), isLink).filter(isLink)) {
    const url = cleanUrl(a.getAttribute('href') ?? '', VR);
    if (!url || !['vr.com.vn', 'www.vr.com.vn'].includes(url.hostname) || !/^\/tin-tuc\/./.test(url.pathname)) continue;
    const href = VR + url.pathname + url.search;
    const heading = collapse(elements(a).find((el) => /^h[1-4]$/.test(tagOf(el)))?.text ?? '');
    const title = heading || collapse(a.structuredText);
    const known = found.get(href);
    if (title && (!known || (heading && !known.fromHeading))) found.set(href, { title, fromHeading: !!heading });
  }
  return [...found].map(([url, { title }]) => ({ url, title, summary: '', publishedAt: null }));
}

// ---- article page ----

const NOISE = new Set(['script', 'style', 'noscript', 'template', 'nav', 'footer', 'aside', 'figure', 'figcaption', 'form']);
/** Boxes pointing at other stories: VCCorp marks them by `type`, others by class. `relative` is not one. */
const RELATED_CLASS = /related|lien-?quan|(?:^|[\s_-])relate(?:$|[\s_-])/i;
const RELATED_HEADING = /^tin liên quan\s*(?::|$)/i;
const CONTAINER_CLASSES = ['detail-content', 'fck_detail', 'entry-content', 'article-content'];
const LEAD_CLASS = /sapo|description/i;
/** Containers beyond this many are not compared. */
const MAX_CONTAINERS = 30;

/** The element's own words and those of its direct children: enough for a heading or a date line. */
function ownText(el: HTMLElement): string {
  const texts = el.childNodes.flatMap((n) => (n instanceof HTMLElement ? n.childNodes : [n]));
  return collapse(texts.map((n) => (n instanceof TextNode ? n.text : '')).join(''));
}

/** A container that only ever holds a story's body, unlike a bare <article>, which may be a card. */
const isBodyContainer = (el: HTMLElement) =>
  el.getAttribute('itemprop') === 'articleBody' || CONTAINER_CLASSES.some((name) => el.classList.contains(name));

/** Removes noise and related boxes, rebuilding each child list once. */
function prune(root: HTMLElement): void {
  const all = elements(root);
  // The headline, the body containers and all that wraps them stay, whatever their names say.
  const kept = new Set<HTMLElement>();
  for (const found of [all.find((el) => tagOf(el) === 'h1'), ...all.filter(isBodyContainer)]) {
    for (let el: HTMLElement | null | undefined = found; el && !kept.has(el); el = el.parentNode) kept.add(el);
  }
  const related = (el: HTMLElement) =>
    /^related/i.test(el.getAttribute('type') ?? '') || RELATED_CLASS.test(el.getAttribute('class') ?? '');

  const stack = [root];
  while (stack.length) {
    const el = stack.pop()!;
    let cut = false; // set by a "Tin liên quan" heading: what follows it belongs to that box
    el.childNodes = el.childNodes.filter((child) => {
      if (!(child instanceof HTMLElement)) return !cut;
      if (NOISE.has(tagOf(child))) return false;
      if (kept.has(child)) {
        stack.push(child);
        return true;
      }
      if (cut || related(child)) return false;
      if (/^(?:h[2-6]|p)$/.test(tagOf(child))) {
        const words = ownText(child);
        if (RELATED_HEADING.test(words)) {
          cut = !words.includes(':') || words.endsWith(':');
          return false;
        }
      }
      stack.push(child);
      return true;
    });
  }
}

const isContainer = (el: HTMLElement) => tagOf(el) === 'article' || isBodyContainer(el);

/** The outermost paragraphs and sub-headings; a card nested as its own <article> is left out. */
function paragraphs(container: HTMLElement): HTMLElement[] {
  const isParagraph = (el: HTMLElement) => /^(?:p|h2|h3)$/.test(tagOf(el));
  return elements(container, (el) => tagOf(el) === 'article' || isParagraph(el)).filter(isParagraph);
}

const textLength = (ps: HTMLElement[]) => ps.reduce((n, p) => n + collapse(p.text).length, 0);
const longest = (groups: HTMLElement[][]) =>
  groups.map((ps) => ({ ps, length: textLength(ps) })).sort((a, b) => b.length - a.length)[0]?.ps ?? [];

/**
 * The paragraphs of the content container that holds the headline, else of the first one after it
 * (a longer related card must not win), else of the fullest one. With no known container: the
 * parent with the most text in `<p>`.
 */
function bodyOf(all: HTMLElement[], headline: HTMLElement | undefined): HTMLElement[] {
  const found = all
    .flatMap((el, at) => (isContainer(el) ? [{ el, at }] : []))
    .slice(0, MAX_CONTAINERS)
    .map((c) => ({ ...c, ps: paragraphs(c.el) }))
    .filter((c) => textLength(c.ps) > 0);
  if (headline) {
    const at = all.indexOf(headline);
    const holding = found.filter((c) => elements(c.el).includes(headline));
    if (holding.length) return longest(holding.map((c) => c.ps));
    // A bare <article> between the headline and the body may be an author box.
    const after = found.filter((c) => c.at > at);
    const following = after.find((c) => isBodyContainer(c.el)) ?? after[0];
    if (following) return following.ps;
  }
  if (found.length) return longest(found.map((c) => c.ps));

  const byParent = new Map<HTMLElement, HTMLElement[]>();
  for (const p of all) {
    if (tagOf(p) !== 'p') continue;
    const group = byParent.get(p.parentNode!);
    if (group) group.push(p);
    else byParent.set(p.parentNode!, [p]);
  }
  return longest([...byParent.values()]);
}

/** Some outlets put the lead beside the headline, outside the content container. */
function leadOf(all: HTMLElement[], headline: HTMLElement, body: HTMLElement[]): HTMLElement[] {
  const from = all.indexOf(headline);
  const to = all.indexOf(body[0]!);
  return (headline.parentNode?.childNodes ?? []).filter((n): n is HTMLElement => {
    if (!(n instanceof HTMLElement) || !['p', 'h2'].includes(tagOf(n)) || body.includes(n)) return false;
    const at = all.indexOf(n);
    return (at > from && at < to) || LEAD_CLASS.test(n.getAttribute('class') ?? '');
  });
}

const DATE = String.raw`(?<!\d)(\d{1,2})([/-])(\d{1,2})\2(\d{4})(?!\d)`;
/** An element that only says when: a date, maybe with a time. */
const DATE_LINE = new RegExp(String.raw`^${DATE}(?:[ ,|-]+\d{1,2}:\d{2}(?: ?GMT ?\+ ?\d)?)?$`, 'i');

/** dd/mm/yyyy, or null when there is no such day. */
function toDate(match: RegExpExecArray | null): string | null {
  if (!match) return null;
  const [, d, , m, y] = match;
  if (!instant(Number(y), Number(m), Number(d), 0, 0, 0, 0)) return null;
  return `${d!.padStart(2, '0')}/${m!.padStart(2, '0')}/${y}`;
}

/**
 * The date printed by the headline: a line of its own near it, else a date written between the
 * headline and the first paragraph. Dates further down are usually about the event, not the news.
 */
function dateNear(headline: HTMLElement, body: HTMLElement[]): string | null {
  const scope = elements(headline.parentNode ?? headline);
  // The lead may count as the first paragraph, so the date line may come just after it.
  const end = body[1] ? scope.indexOf(body[1]) : -1;
  for (const el of end < 0 ? scope : scope.slice(0, end)) {
    if (!['time', 'span', 'div', 'p'].includes(tagOf(el))) continue;
    const date = toDate(DATE_LINE.exec(ownText(el)));
    if (date) return date;
  }
  const first = body[0] ? scope.indexOf(body[0]) : -1;
  const from = scope.indexOf(headline);
  if (from < 0 || first < 0) return null;
  for (const el of scope.slice(from + 1, first)) {
    const date = toDate(new RegExp(DATE).exec(ownText(el)));
    if (date) return date;
  }
  return null;
}

export function parseArticle(html: string): { text: string; date: string | null } {
  const root = load(html);
  prune(root);
  const all = elements(root);
  const headline = all.find((el) => tagOf(el) === 'h1');
  const body = bodyOf(all, headline);
  const lead = headline && body.length ? leadOf(all, headline, body) : [];
  const text = [...lead, ...body]
    .map((p) => collapse(p.text))
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_TEXT);
  return { text, date: headline ? dateNear(headline, body) : null };
}

// ---- recall filter ----

/** Kinds of `tàu` that do not run on rails. */
const NOT_A_TRAIN = String.raw`(?! (?:ca|thuy|bien|ngam|san bay|vu tru)\b)`;
const CODES = 'SE|TN|SP|SPT|SNT|SQN|NA|QB|LP|HP';
const RAIL = new RegExp(
  String.raw`\b(?:duong (?:sat|ray|ngang|tau)|trat banh|lai tau|toa tau|toa xe|tau (?:hoa|khach|hang|tong|dam|huc)` +
    String.raw`|(?:doan|chuyen) tau${NOT_A_TRAIN}|(?:${CODES.toLowerCase()})\d{1,2}` +
    String.raw`|tau (?:${CODES.toLowerCase()}) \d{1,2})\b`,
);
/** "SE 4" counts only in capitals: without its tone, "sẽ 3" reads the same. */
const SPACED_CODE = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${CODES}) \d{1,2}(?![\p{L}\p{N}])`, 'u');
/** `ga` is also gas and chicken without its tone, so it needs a second railway word. */
const STATION = /\bga\b/;
const STATION_CONTEXT = new RegExp(String.raw`\b(?:ray|toa|tau${NOT_A_TRAIN})\b`);

/** A cheap first filter that prefers letting doubtful items through; the gate decides later. */
export function isRailCandidate(e: Pick<NewsEntry, 'title' | 'summary'>): boolean {
  const raw = `${e.title}\n${e.summary}`;
  const text = collapse(normalizeVi(raw));
  return SPACED_CODE.test(raw) || RAIL.test(text) || (STATION.test(text) && STATION_CONTEXT.test(text));
}
