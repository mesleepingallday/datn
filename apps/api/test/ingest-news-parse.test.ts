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
  ])('keeps %s', (title) => {
    expect(isRailCandidate({ title, summary: '' })).toBe(true);
  });

  it.each([
    'Tàu cá gặp nạn',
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
