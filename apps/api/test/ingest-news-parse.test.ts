import { readFileSync } from 'node:fs';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { isRailCandidate, parseArticle, parsePubDate, parseRss, parseVrHome } from '../src/ingest/news-parse';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/news/${name}`, import.meta.url), 'utf8');
const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>${items}</channel></rss>`;

describe('parsePubDate', () => {
  it.each([
    ['Tue, 22 Dec 2026 11:55:20 +0700', '2026-12-22T04:55:20.000Z'],
    ['Tue, 22 Dec 2026 04:55:20 GMT', '2026-12-22T04:55:20.000Z'],
    ['12/22/2026 12:45:00 PM', '2026-12-22T05:45:00.000Z'],
    ['12/22/2026 12:05:00 AM', '2026-12-21T17:05:00.000Z'],
    // Tuổi Trẻ puts a narrow no-break space before AM and PM.
    ['12/22/2026 3:34:00\u202fPM', '2026-12-22T08:34:00.000Z'],
  ])('reads %s', (input, iso) => {
    expect(parsePubDate(input)?.toISOString()).toBe(iso);
  });

  it.each(['', 'hôm qua', '13/40/2026 1:00:00 PM', '2/30/2026 1:00:00 PM', '12/22/2026 13:00:00 PM', 'Tue, 31 Feb 2026 11:00:00 +0700', 'Tue, 22 Dec 2026 25:00:00 +0700'])(
    'rejects %j',
    (input) => {
      expect(parsePubDate(input)).toBeNull();
    },
  );
});

describe('parseRss', () => {
  const entries = () => parseRss(fixture('rss.xml'));

  it('turns CDATA with HTML into plain text and cleans the url', () => {
    expect(entries()[0]).toEqual({
      url: 'https://example.vn/a.html?id=7',
      title: 'Sạt lở đường sắt qua đèo mẫu',
      summary: 'Mưa lớn làm sạt lở taluy. Tàu phải chờ.',
      publishedAt: new Date('2026-12-22T08:34:00Z'),
    });
  });

  it('decodes entities and strips escaped HTML', () => {
    expect(entries()[1]).toEqual({
      url: 'https://example.vn/b.html?a=1&b=2',
      title: 'Giá vàng & ngoại tệ "mẫu"',
      summary: 'Tăng nhẹ.',
      publishedAt: new Date('2026-12-22T04:55:20Z'),
    });
  });

  it('skips repeated urls and items without a title or an https link', () => {
    expect(entries()).toHaveLength(2);
  });

  it('returns a list for a feed with one item, and [] for a feed with none', () => {
    const one = parseRss(rss('<item><title>Một</title><link>https://example.vn/1</link></item>'));
    expect(one).toEqual([{ url: 'https://example.vn/1', title: 'Một', summary: '', publishedAt: null }]);
    expect(parseRss(rss(''))).toEqual([]);
    expect(parseRss('<rss version="2.0"><channel/></rss>')).toEqual([]);
  });

  it.each([
    ['cut off XML', '<rss><channel><item><title>a</title>'],
    ['an HTML page', '<!DOCTYPE html><html><body>Lỗi</body></html>'],
    ['XML that is not a feed', '<?xml version="1.0"?><urlset><url/></urlset>'],
    ['plain text', 'Service unavailable'],
    ['nothing', ''],
    ['entity declarations', '<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><rss><channel><item><title>&b;</title></item></channel></rss>'],
  ])('throws on %s', (_, xml) => {
    expect(() => parseRss(xml)).toThrow(/RSS/);
  });
});

describe('parseVrHome', () => {
  it('lists each article once, with its title', () => {
    expect(parseVrHome(fixture('vr-home.html'))).toEqual(
      [
        ['tin-noi-bat', 'Tin nổi bật mẫu'],
        ['tin-thu-hai', 'Tin thứ hai & phụ đề'],
        ['tin-tuyet-doi', 'Tin tuyệt đối'],
      ].map(([slug, title]) => ({ url: `https://vr.com.vn/tin-tuc/${slug}`, title, summary: '', publishedAt: null })),
    );
  });
});

/** A Tuổi Trẻ page with the given content of the body. */
const tuoitre = (body: string, around = '') =>
  `<h1>T</h1><div class="detail-content" itemprop="articleBody">${body}</div>${around}`;
/** A vr.com.vn page: the lead, the date line, the rest. */
const vrPage = (date: string, body = '<p>Đoạn hai.</p>') =>
  `<article class="max-w-3xl"><h1>T</h1><div class="prose"><p>Đoạn một.</p></div>` +
  `<div class="border-y"><span>${date}</span></div><div class="prose">${body}</div></article>`;

describe('parseArticle', () => {
  it.each([
    ['tuoitre', 'Sa-pô của bài.\nĐoạn một xuống dòng.\nMục nhỏ & phụ\nĐoạn hai.', null],
    ['baochinhphu', 'Sa-pô của bài.\nĐoạn một.\nĐoạn hai.', null],
    ['vnexpress', 'Sa-pô của bài.\nĐoạn một.\nĐoạn hai.', null],
    ['vnexpress-photo', 'Sa-pô của phóng sự ảnh.\nẢnh một.\nẢnh hai.', null],
    ['vr', 'Đoạn dẫn: từ ngày 1-1-2027 chạy thêm tàu.\nĐoạn một.\nMục nhỏ\nĐoạn hai & hết.', '02/01/2027'],
  ])('reads only the story of a %s page', (name, text, date) => {
    expect(parseArticle(fixture(`article-${name}.html`))).toEqual({ text, date });
  });

  it.each([
    ['tuoitre-no-lead', 'Đoạn một.'],
    ['vnexpress-photo-no-lead', 'Ảnh một.'],
  ])("takes no other box's lead for a story without one (%s)", (name, text) => {
    expect(parseArticle(fixture(`article-${name}.html`)).text).toBe(text);
  });

  it.each(['TTO - ', 'TTO – ', '(Chinhphu.vn) – ', '(PLVN) - '])('leaves out the agency mark "%s" at the start', (mark) => {
    expect(parseArticle(tuoitre(`<p>${mark}Sáng 22/12, tàu trật bánh.</p>`)).text).toBe('Sáng 22/12, tàu trật bánh.');
  });

  it.each(['SE1 - SE3 dừng tại ga Huế.', 'Huế - Đà Nẵng tê liệt.', '(Km 5+200) - đường sắt sạt lở.', 'BOT - trạm thu phí.'])('keeps "%s"', (text) => {
    expect(parseArticle(tuoitre(`<p>${text}</p>`)).text).toBe(text);
  });

  const sapo = '<p class="detail-sapo">Sa-pô của tin khác.</p>';
  const description = '<p class="description">Mô tả của tin khác.</p>';

  it.each([
    ['before the headline (Tuổi Trẻ)', sapo + tuoitre('<p>Thân bài.</p>')],
    ['before the headline (VnExpress)', `${description}<article class="fck_detail"><h1>T</h1><p>Thân bài.</p></article>`],
    ['after the first caption', `<article class="fck_detail"><h1>T</h1><div class="item_slide_show"><div class="desc_cation"><p>Thân bài.</p></div></div><div class="box-more">${description}</div></article>`],
  ])('takes no lead %s', (_, html) => {
    expect(parseArticle(html).text).toBe('Thân bài.');
  });

  it('takes no lead when two sit between the headline and the body', () => {
    const html = '<h1>T</h1><p class="detail-sapo">Một.</p><p class="detail-sapo">Hai.</p><div class="detail-content" itemprop="articleBody"><p>Thân bài.</p></div>';
    expect(parseArticle(html).text).toBe('Thân bài.');
  });

  it('cuts the text at 8,000 characters', () => {
    expect(parseArticle(tuoitre(`<p>${'a '.repeat(6000)}</p>`)).text).toHaveLength(8000);
  });

  const other = '<p>Tàu trật bánh ở nơi khác.</p>';

  it.each([
    ['a related box with a content class', `<div class="related"><div class="detail-content">${other}</div></div>`],
    ['an author <article> first', '<article><p>Tác giả A</p></article>'],
  ])('is not led astray by %s', (_, trap) => {
    expect(parseArticle(tuoitre('<p>Thân bài.</p>', trap)).text).toBe('Thân bài.');
    expect(parseArticle(trap + tuoitre('<p>Thân bài.</p>')).text).toBe('Thân bài.');
  });

  it('is not led astray by a wrapper named like a related box', () => {
    expect(parseArticle(`<div class="content has-related">${tuoitre('<p>Thân bài.</p>')}</div>`).text).toBe('Thân bài.');
  });

  it.each([
    ['an empty page', '<html><body></body></html>'],
    ['another site', `<article><h1>T</h1>${other}</article>`],
    ['a redesigned body beside a box with a content class', `<h1>T</h1><div class="new-body">${other}</div><div class="related"><div class="detail-content">${other}</div></div>`],
    ['two bodies', tuoitre('<p>Thân bài.</p>', tuoitre(other))],
    ['two vr.com.vn bodies', vrPage('1/1/2027') + vrPage('1/1/2027')],
    ['two VnExpress bodies', `<article class="fck_detail">${other}</article><article class="fck_detail">${other}</article>`],
    ['a body with a picture only', `<h1>T</h1><p class="detail-sapo">Sa-pô.</p>${tuoitre('<figure><p>Chú thích.</p></figure>')}`],
    ['paragraphs only inside boxes', tuoitre(`<div type="RelatedNewsBox">${other}</div>`)],
  ])('throws on %s', (_, html) => {
    expect(() => parseArticle(html)).toThrow('article body not found');
  });
});

describe('parseArticle date', () => {
  it.each([
    ['the date line', vrPage('22/12/2026'), '22/12/2026'],
    ['a date line with a time', vrPage('2-1-2027 08:30'), '02/01/2027'],
    ['an impossible date', vrPage('31/2/2026'), null],
    ['only a date in the body', vrPage('', '<p>31/12/2026</p>'), null],
  ])('reads %s', (_, html, date) => {
    expect(parseArticle(html).date).toBe(date);
  });
});

describe('isRailCandidate', () => {
  it.each([
    'Sạt lở đường sắt Bắc - Nam',
    'Sat lo duong sat',
    'Tàu SE3 trật bánh',
    'Tàu TN1 đến trễ',
    'Tàu hỏa đâm xe tải',
    'Tàu hoả chậm giờ',
    'Thêm tàu khách dịp Tết',
    'Tàu hàng gặp sự cố',
    'Đoàn tàu dừng giữa đèo',
    'Ga Huế đón thêm nhiều chuyến tàu',
    'Ngập đường ray qua Phú Yên',
    'Metro số 1: đoàn tàu dừng đột ngột',
    'Bị tàu tông tử vong khi băng qua đường ngang',
    'Tàu đâm ô tô ở Đồng Nai',
    'Tàu húc văng xe máy',
    'Tàu SE 4 đến muộn',
    'HĐ1 dừng ở Lăng Cô',
    'H\u00d01 dừng ở Lăng Cô',
    'HQ2 chậm giờ',
    'PL 1 chậm giờ',
    'SNT3 chậm giờ',
    'Họp chợ trên đường tàu',
    'Ùn tắc tại đường ngang dân sinh',
  ])('keeps %s', (title) => {
    expect(isRailCandidate({ title, summary: '' })).toBe(true);
  });

  it.each([
    'Tàu cá gặp nạn',
    'Tàu cá đâm vào đá ngầm',
    'Đoàn tàu cá ra khơi',
    'Tàu thủy mắc cạn',
    'Tàu biển cập cảng',
    'Tàu ngầm mới',
    'Tàu sân bay đến thăm',
    'Phóng tàu vũ trụ',
    'Giá vàng',
    'Giá gà tăng mạnh',
    'Nổ bình ga trong nhà dân',
    'Các nhà ga sân bay quá tải',
    'Xe SE đời mới sẽ 3 lần rẻ hơn',
  ])('drops %s', (title) => {
    expect(isRailCandidate({ title, summary: '' })).toBe(false);
  });

  it('reads the summary too, on whole words only', () => {
    expect(isRailCandidate({ title: 'Mưa lũ miền Trung', summary: 'Nhiều đoạn đường sắt bị ngập.' })).toBe(true);
    expect(isRailCandidate({ title: 'Công ty Base1 báo lãi', summary: '' })).toBe(false);
  });
});

describe('hostile pages', () => {
  // Just under the limit of 6,000 "<".
  const shapes = { 'unclosed divs': '<div>x'.repeat(5990), 'empty navs': '<nav></nav>'.repeat(2990), paragraphs: '<p>a</p>'.repeat(2990) };
  const readers = {
    parseArticle,
    parseVrHome,
    parseRss: (s: string) => parseRss(rss(`<item><title>t</title><link>https://example.vn/1</link><description><![CDATA[${s}]]></description></item>`)),
  };
  const timed = (run: () => unknown) => {
    const start = performance.now();
    try {
      run();
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
    }
    return performance.now() - start;
  };

  // The HTML library itself is quadratic on unclosed tags (about 0.5 s at the limit), so the limit is
  // what bounds the time. Against its bare parse a reader may add little. The two are timed one right after
  // the other, and the best of three rounds counts, as the load of the machine changes from second to second.
  it.each(Object.entries(shapes))('costs little more than one bare parse on %s', { timeout: 60_000 }, (_, html) => {
    for (const read of Object.values(readers)) {
      const extra = [0, 1, 2].map(() => {
        const baseline = timed(() => parse(html));
        return timed(() => read(html)) - 3 * baseline;
      });
      expect(Math.min(...extra)).toBeLessThan(250);
    }
  });

  it.each(Object.entries(readers))('%s takes 6,000 "<" and refuses more', (_, read) => {
    const refused = (count: number) => {
      try {
        // <br> counts towards the limit and is cheap to parse, so a busy machine cannot time this out.
        read('<br>'.repeat(count));
      } catch (e) {
        return String(e).includes('too much markup');
      }
      return false;
    };
    // The feed around a description has a few "<" of its own.
    expect(refused(5900)).toBe(false);
    expect(refused(6001)).toBe(true);
  });

  it('refuses markup nested too deeply with an error', () => {
    const html = `${'<div>'.repeat(2900)}x${'</div>'.repeat(2900)}`;
    expect(() => parseArticle(html)).toThrow(/nested too deeply/);
    expect(() => parseVrHome(html)).toThrow(/nested too deeply/);
  });

  // The old tag patterns took over half a minute on these.
  it.each(['<a', '<p ', '<div', '<!'])('refuses a title and summary of repeated %j at once', { timeout: 60_000 }, (unit) => {
    const bad = unit.repeat(Math.floor(200_000 / unit.length));
    const xml = rss(`<item><title>t<![CDATA[${bad}]]></title><link>https://example.vn/1</link><description><![CDATA[${bad}]]></description></item>`);
    expect(timed(() => parseRss(xml))).toBeLessThan(5000);
  });
});

describe('parseRss leaves alone', () => {
  const one = (link: string, summary = '') =>
    parseRss(rss(`<item><title>t</title><link><![CDATA[${link}]]></link><description><![CDATA[${summary}]]></description></item>`))[0]!;

  it('a doctype quoted inside CDATA or a comment', () => {
    expect(one('https://example.vn/1', '<!DOCTYPE html><p>Nội dung</p>').summary).toBe('Nội dung');
    expect(parseRss(rss('<!-- <!DOCTYPE x> -->'))).toEqual([]);
  });

  it('the encoding of the other query parameters', () => {
    expect(one('https://example.vn/a?q=a%20b+c&utm_source=x&d=%2F&flag').url).toBe('https://example.vn/a?q=a%20b+c&d=%2F&flag');
  });
});

