import { describe, expect, it } from 'vitest';
import { hasLocationConflict, parseKm, resolveLocation } from '../src/ingest/location';
import { extraction, line } from './news-fixtures';

const at = (locationQuote: string, stationFrom: string | null = null, stationTo: string | null = null) => ({
  ...extraction, locationQuote, stationFrom, stationTo,
});

describe('parseKm', () => {
  it.each([
    ['Km 765+200', 765.2, null],
    ['km1286+400', 1286.4, null],
    ['Km 1.136+850', 1136.85, null],
    ['KM 765 + 200, phường Hải Vân', 765.2, null],
    ['tại Km 765.', 765, null],
    ['Km 765+200 (lý trình Km 765+200)', 765.2, null],
    ['từ Km 12+100 đến Km 13+000', 12.1, 13],
    ['Km 13+000 - Km 12+100', 12.1, 13],
    ['Km 12+100 đến 13+000', 12.1, 13],
    ['Km 12+100, dài 5 km', 12.1, null],
  ])('reads %s', (quote, km, kmEnd) => {
    expect(parseKm(quote)).toEqual({ km, kmEnd });
  });

  it.each([
    'dài 5 km',
    'cách ga 5 km 200 m',
    'tốc độ 5 km/h',
    '',
    'Km 12+100 và Km 50+300',
    'Km 1, Km 2, Km 3',
    'Km 765,2',
    'Km 765.2',
    'Km 765+20',
    'Km 765 - 770',
    'Km 765+200 đến +500',
  ])('does not guess from "%s"', (quote) => {
    expect(parseKm(quote)).toBeNull();
  });
});

describe('parseKm, a marker written without "km"', () => {
  it.each([
    ['tại đoạn đường sắt 751+620 thuộc khu gian Lăng Cô - Thừa Lưu', 751.62],
    ['Tàu trật bánh trên đường sắt tại 751+620, xã Lộc Thủy', 751.62],
    ['Đường sắt sạt lở ở vị trí 1231+100', 1231.1],
    ['đường sắt Bắc Nam, đoạn đường sắt lý trình 1.231+100', 1231.1],
  ])('reads "%s"', (quote, km) => {
    expect(parseKm(quote)).toEqual({ km, kmEnd: null });
  });

  it.each([
    'tại vị trí 751+620',
    // The railway words have to stand before it, in its clause.
    'Đê sông Hồng sạt lở tại 101+500, gần đường sắt.',
    'Gần đường sắt, đê sông Hồng sạt lở tại 101+500',
    'Đê sông Hồng sạt lở tại 101+500 gần đường sắt',
    'tại 751+620 quốc lộ 1, gần đường sắt',
    'đường tỉnh 751+620 giao đường sắt',
    'tại đoạn đường sắt 751+62',
    'tại đoạn đường sắt 751+6200',
    'tại đoạn đường sắt 751 + 620',
    'tại đoạn đường sắt 751+620+100',
    'tại đoạn đường sắt 751+620 và 752+100',
    'từ 751+620 đến 752+100 đường sắt',
    'Số điện thoại đường sắt 190+010',
    'Đường dây nóng của đường sắt, gọi 024+394',
    'Đường sắt 024+394',
    'Đường sắt chở 200+300 hành khách',
    'Đường sắt bán thêm tại 200+300 chỗ',
    'Chi cho đường sắt 200+300 tỷ đồng',
    'Đội đường sắt thắng với tỷ số 100+200',
    'Đường sắt 200+300 = 500',
    'Đường sắt tại 100+000 dân',
    'Từ 100+200 lên 300 chuyến đường sắt',
  ])('does not take "%s"', (quote) => {
    expect(parseKm(quote)).toBeNull();
  });

  it('reads the sentence around the quote', () => {
    expect(parseKm('tại 751+620', ['Tàu trật bánh trên đường sắt tại 751+620'])).toEqual({ km: 751.62, kmEnd: null });
    expect(parseKm('tại đoạn đường sắt 751+620', ['Trên quốc lộ 1, tại đoạn đường sắt 751+620'])).toBeNull();
  });
});

describe('resolveLocation', () => {
  it('gives the section between two stations, ordered by km', () => {
    const expected = { km: 688, kmEnd: 791, placeVi: 'đoạn ga Huế – ga Đà Nẵng', placeEn: 'between Hue and Da Nang stations' };
    expect(resolveLocation(at('giữa ga Huế và ga Đà Nẵng', 'Huế', 'Đà Nẵng'), line)).toEqual(expected);
    expect(resolveLocation(at('khu gian Đà Nẵng - Huế', 'nhà ga Đà Nẵng (TP Đà Nẵng)', 'ga Huế'), line)).toEqual(expected);
    expect(resolveLocation(at('đoạn từ ga Huế đến Đà Nẵng', 'Huế', 'Đà Nẵng'), line)).toEqual(expected);
  });

  it('gives the section around one station, at most 30 km each side', () => {
    expect(resolveLocation(at('gần ga Vinh', 'Vinh'), line)).toEqual({
      km: 289, kmEnd: 340, placeVi: 'khu vực ga Vinh', placeEn: 'near Vinh station',
    });
    expect(resolveLocation(at('ga Hà Nội', 'Hà Nội', 'Hà Nội'), line)).toMatchObject({ km: 0, kmEnd: 30 });
    expect(resolveLocation(at('ga Sài Gòn', null, 'Sài Gòn'), line)).toMatchObject({ km: 1697, kmEnd: 1726 });
  });

  it('prefers a km marker and keeps the station as the place name', () => {
    expect(resolveLocation(at('Km 320+500, gần ga Vinh', 'Vinh'), line)).toEqual({
      km: 320.5, kmEnd: null, placeVi: 'khu vực ga Vinh', placeEn: 'near Vinh station',
    });
  });

  it('names the place by km when no station is known', () => {
    expect(resolveLocation(at('Km 765+200'), line)).toEqual({ km: 765.2, kmEnd: null, placeVi: 'Km 765+200', placeEn: 'Km 765+200' });
    expect(resolveLocation(at('Km 12+100 - Km 13+000'), line)).toMatchObject({ km: 12.1, kmEnd: 13, placeVi: 'Km 12+100 – Km 13+000' });
  });

  it('does not take a city for a station', () => {
    expect(resolveLocation(at('tại thành phố Huế', 'Huế'), line)).toBeNull();
    expect(resolveLocation(at('người dân nuôi gà ở Vinh', 'Vinh'), line)).toBeNull();
  });

  it.each([
    ['Từ ga Vinh, mưa lớn tại Huế', 'Huế'],
    ['Từ ga Vinh, mưa lớn', 'Vinh'],
    ['cách ga Đông Hà 5 km, hướng đi Huế', 'Huế'],
    ['cách ga Vinh 100 km', 'Vinh'],
    ['tàu từ Sài Gòn gặp nạn gần ga Bình Triệu', 'Sài Gòn'],
    ['khách được chuyển bằng ô tô đến ga Huế', 'Huế'],
    ['tàu chạy từ ga Vinh đến ga Huế', 'Huế'],
    ['gần ga Gia Lâm', 'Giã'],
    ['gần ga Vinh Lộc', 'Vinh'],
    ['gần ga Tam Kỳ Công', 'Tam Kỳ'],
    ['Nổ bình ga tại Huế', 'Huế'],
    ['gần ga Hue', 'Huế'],
  ])('does not locate "%s" at %s', (quote, name) => {
    expect(resolveLocation(at(quote, name), line)).toBeNull();
  });

  it.each([
    ['cách ga Đông Hà 5 km, hướng đi Huế', 'Đông Hà'],
    ['tại nhà ga Vinh (Nghệ An)', 'Vinh'],
    ['GẦN GA VINH', 'Vinh'],
    ['Tàu dừng ở ga Vinh SE1 chậm', 'Vinh'],
    ['ga Giã Km 1254', 'Giã'],
    ['khu gian Lăng Cô - Đà Nẵng', 'Đà Nẵng'],
  ])('locates "%s" at %s', (quote, name) => {
    expect(resolveLocation(at(quote, name), line)?.placeVi).toBe(`khu vực ga ${name}`);
  });

  it('needs the station in the quote as whole words, and named by the model', () => {
    expect(resolveLocation(at('gần ga Lăng Cô', 'Huế'), line)).toBeNull();
    expect(resolveLocation(at('ga tại một quốc gia', null), line)).toBeNull();
    expect(resolveLocation(at('ga Vinhomes', 'Vinh'), line)).toBeNull();
    expect(resolveLocation(at('gần ga Huế'), line)).toBeNull();
  });

  it('accepts long aliases and other accents, not short aliases', () => {
    expect(resolveLocation(at('ga Saigon', 'Saigon'), line)).toMatchObject({ placeVi: 'khu vực ga Sài Gòn' });
    expect(resolveLocation(at('ga Biên Hoà', 'Biên Hoà'), line)).toMatchObject({ placeVi: 'khu vực ga Biên Hòa' });
    expect(resolveLocation(at('ga DN', 'DN'), line)).toBeNull();
  });
});

describe('hasLocationConflict', () => {
  it('compares the km with the stations of the sentence also when the model named none', () => {
    const none = (quote: string) => ({ ...at(quote, ''), stationFrom: null, stationTo: null });
    expect(hasLocationConflict(none('Tàu trật bánh tại Km 5+200, ga Vinh'), line)).toBe(true);
    expect(hasLocationConflict(none('Tàu trật bánh tại Km 320+500, ga Vinh'), line)).toBe(false);
    expect(hasLocationConflict(none('Tàu từ ga Vinh trật bánh tại Km 5+200'), line)).toBe(true);
    expect(hasLocationConflict(none('Tàu từ ga Vinh đi ga Hà Nội trật bánh tại Km 150+200'), line)).toBe(false);
    expect(hasLocationConflict(none('Tàu trật bánh tại Km 150+200, tỉnh Biên Hòa'), line)).toBe(false);
  });

  it('allows up to 60 km from a station or a section', () => {
    expect(hasLocationConflict(at('Km 379+000, ga Vinh', 'Vinh'), line)).toBe(false);
    expect(hasLocationConflict(at('Km 379+001, ga Vinh', 'Vinh'), line)).toBe(true);
    expect(hasLocationConflict(at('Km 740, ga Huế - ga Đà Nẵng', 'Huế', 'Đà Nẵng'), line)).toBe(false);
    expect(hasLocationConflict(at('Km 852, ga Huế - ga Đà Nẵng', 'Huế', 'Đà Nẵng'), line)).toBe(true);
  });

  it('checks both ends of a km range, and its length', () => {
    expect(hasLocationConflict(at('Km 350 - Km 385, ga Vinh', 'Vinh'), line)).toBe(true);
    expect(hasLocationConflict(at('Km 100+000 đến Km 160+000'), line)).toBe(false);
    expect(hasLocationConflict(at('Km 100+000 đến Km 160+100'), line)).toBe(true);
  });

  it('refuses a section of more than 250 km between two stations, with or without a km', () => {
    const three = [
      { ...line[0]!, km: 0 },
      { ...line[1]!, km: 250 },
      { ...line[2]!, km: 500.1 },
    ];
    expect(hasLocationConflict(at('ga Hà Nội - ga Phủ Lý', 'Hà Nội', 'Phủ Lý'), three)).toBe(false);
    expect(hasLocationConflict(at('ga Phủ Lý - ga Chợ Sy', 'Phủ Lý', 'Chợ Sy'), three)).toBe(true);
    expect(hasLocationConflict(at('Km 300, ga Phủ Lý - ga Chợ Sy', 'Phủ Lý', 'Chợ Sy'), three)).toBe(true);
    expect(hasLocationConflict(at('tuyến ga Hà Nội - ga Sài Gòn', 'Hà Nội', 'Sài Gòn'), line)).toBe(true);
  });

  it('refuses km outside the line', () => {
    expect(hasLocationConflict(at('Km 0'), line)).toBe(false);
    expect(hasLocationConflict(at('Km 1726'), line)).toBe(false);
    expect(hasLocationConflict(at('Km 1726+100'), line)).toBe(true);
    expect(hasLocationConflict(at('Km 1720 - Km 1730'), line)).toBe(true);
  });

  it('refuses the km of a road, with or without a station', () => {
    expect(hasLocationConflict(at('Km 12 quốc lộ 1'), line)).toBe(true);
    expect(hasLocationConflict(at('Km 320+500 trên QL1A, gần ga Vinh', 'Vinh'), line)).toBe(true);
    expect(hasLocationConflict(at('quốc lộ 1 đoạn Km 320, gần ga Vinh', 'Vinh'), line)).toBe(true);
    expect(hasLocationConflict(at('Km 890+100 đoạn qua cao tốc Bắc Nam'), line)).toBe(true);
    expect(hasLocationConflict(at('đường ngang giao quốc lộ 1 tại Km 765+200 đường sắt Bắc Nam'), line)).toBe(false);
    expect(hasLocationConflict(at('Km 320+500, cách quốc lộ 1 khoảng 50 m'), line)).toBe(false);
  });
});
