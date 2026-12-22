import { readFileSync } from 'node:fs';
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

describe('parseArticle', () => {
  it('keeps the body of the main article, one paragraph per line, and finds the date line', () => {
    expect(parseArticle(fixture('article.html'))).toEqual({
      text: 'Đoạn dẫn: từ ngày 1-1-2027 chạy thêm tàu.\nĐoạn một xuống dòng.\nĐoạn hai & hết.',
      date: '02/01/2027',
    });
  });

  it('uses the content container without <article>, and keeps the lead beside it', () => {
    expect(parseArticle(fixture('article-containers.html'))).toEqual({
      text: 'Đoạn sa-pô nằm ngoài khung nội dung.\nMục nhỏ\nNội dung chính của bài viết mẫu, đủ dài để được chọn làm khung nội dung của trang này.',
      date: '22/12/2026',
    });
  });

  it('falls back to the largest group of paragraphs', () => {
    const html = '<body><div><p>Ngắn.</p></div><div><p>Đoạn thứ nhất của bài.</p><p>Đoạn thứ hai của bài.</p></div></body>';
    expect(parseArticle(html)).toEqual({ text: 'Đoạn thứ nhất của bài.\nĐoạn thứ hai của bài.', date: null });
  });

  it('cuts the text at 8,000 characters', () => {
    expect(parseArticle(`<article><p>${'a '.repeat(6000)}</p></article>`).text).toHaveLength(8000);
  });

  it('returns no text and no date for an empty page', () => {
    expect(parseArticle('<html><body></body></html>')).toEqual({ text: '', date: null });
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

describe('parseArticle takes only the article', () => {
  it('drops related boxes inside the content', () => {
    expect(parseArticle(fixture('article-related-boxes.html')).text).toBe('Đoạn chính thứ nhất của bài.\nĐoạn chính thứ hai.');
  });

  it('takes a lead only between the headline and the content, or marked as one', () => {
    expect(parseArticle(fixture('article-sibling-lead.html')).text).toBe('Sa-pô thật của bài.\nSa-pô đặt sau khung.\nThân bài.');
  });

  it('prefers the container that follows the headline over a longer card', () => {
    expect(parseArticle(fixture('article-long-card.html')).text).toBe('Bài chính ngắn.');
  });

  it('prefers the container that holds the headline, and skips cards inside it', () => {
    const html = `<article><h1>T</h1><p>Bài chính.</p><article><p>Thẻ lồng bên trong.</p></article></article><article><p>${'Thẻ dài. '.repeat(20)}</p></article>`;
    expect(parseArticle(html).text).toBe('Bài chính.');
  });
});

describe('parseArticle date', () => {
  const page = (beforeBody: string, afterBody = '') => `<article><h1>T</h1>${beforeBody}<p>Đoạn một.</p><p>Đoạn hai.</p>${afterBody}</article>`;

  it.each([
    ['a date line', page('<span>2/1/2027</span>'), '02/01/2027'],
    ['text between the headline and the body', page('<div>Thứ ba, 22/12/2026, 15:34</div>'), '22/12/2026'],
    ['an event date in the body', page('').replace('Đoạn hai.', 'Chạy thêm tàu ngày 31/12/2026.'), null],
    ['a date line after the body began', page('', '<span>1/1/2027</span>'), null],
    ['an impossible date line', page('<span>31/2/2026</span>'), null],
    ['an impossible date in the text', page('<div>Ngày 31/2/2026</div>'), null],
  ])('reads %s', (_, html, date) => {
    expect(parseArticle(html).date).toBe(date);
  });
});

describe('hostile pages', () => {
  // Just under the limit of 8,000 "<".
  const shapes = { 'unclosed divs': '<div>x'.repeat(7990), 'empty navs': '<nav></nav>'.repeat(3990), paragraphs: '<p>a</p>'.repeat(3990) };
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

  it.each(Object.entries(shapes))('reads %s just under the limit quickly', (_, html) => {
    // Under a second alone; the margin is for a loaded test machine.
    for (const read of Object.values(readers)) expect(timed(() => read(html))).toBeLessThan(2500);
  });

  it.each(Object.entries(readers))('%s refuses a page with too much markup', (_, read) => {
    expect(() => read('<p>a</p>'.repeat(5000))).toThrow(/too much markup/);
  });

  it('refuses markup nested too deeply with an error', () => {
    const html = `${'<div>'.repeat(3900)}x${'</div>'.repeat(3900)}`;
    expect(() => parseArticle(html)).toThrow(/nested too deeply/);
    expect(() => parseVrHome(html)).toThrow(/nested too deeply/);
  });

  it.each(['<a', '<p ', '<div', '<!'])('strips a title and summary of repeated %j quickly', (unit) => {
    const bad = unit.repeat(Math.floor(200_000 / unit.length));
    const xml = rss(`<item><title>t<![CDATA[${bad}]]></title><link>https://example.vn/1</link><description><![CDATA[${bad}]]></description></item>`);
    expect(timed(() => parseRss(xml))).toBeLessThan(1000);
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

describe('parseArticle with wrappers named like related boxes', () => {
  const body = '<p>Thân bài.</p>';

  it.each([
    ['a wrapper of the body', `<h1>T</h1><div class="content has-related"><div class="detail-content">${body}</div></div>`],
    ['the body itself', `<h1>T</h1><div class="detail-content no-related">${body}</div>`],
    ['a wrapper of an articleBody', `<h1>T</h1><div type="RelatedNews"><div itemprop="articleBody">${body}</div></div>`],
  ])('keeps %s', (_, html) => {
    expect(parseArticle(html).text).toBe('Thân bài.');
  });

  it('still drops a related box that holds only bare cards', () => {
    const html = `<h1>T</h1><div class="detail-content">${body}<div class="related"><article><p>Thẻ khác.</p></article></div></div>`;
    expect(parseArticle(html).text).toBe('Thân bài.');
  });

  it('prefers a content container after the headline to a bare <article>', () => {
    const html = `<h1>T</h1><article><p>Tác giả A</p></article><div class="detail-content">${body}</div>`;
    expect(parseArticle(html).text).toBe('Thân bài.');
  });
});
