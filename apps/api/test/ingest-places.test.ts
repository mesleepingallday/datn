import { describe, expect, it } from 'vitest';
import { hasLocationConflict, resolveLocation } from '../src/ingest/location';
import { withSmallStations } from '../src/ingest/places';
import { extraction } from './news-fixtures';
import { northSouth } from './news-eval';

const { line, otherStations } = await northSouth();
const names = line.map((s) => s.nameVi);
const at = (locationQuote: string, stationFrom: string, stationTo: string | null = null) =>
  resolveLocation({ ...extraction, locationQuote, stationFrom, stationTo }, line);

describe('withSmallStations', () => {
  it('adds the stations without a passenger stop, in order of km, and none twice', () => {
    expect(names).toEqual(expect.arrayContaining(['Vân Canh', 'Hòa Duyệt', 'Hải Vân Bắc']));
    expect(line.map((s) => s.km)).toEqual(line.map((s) => s.km).toSorted((a, b) => a - b));
    expect(names.filter((n) => /^Biên H/.test(n))).toHaveLength(1);
    expect(withSmallStations(line)).toHaveLength(line.length);
  });

  it('keeps what is known of a station: its km, aliases and English name', () => {
    expect(line.find((s) => s.nameVi === 'Sài Gòn')).toMatchObject({ km: 1726, nameEn: 'Sai Gon' });
    expect(line.find((s) => s.nameVi === 'Đại Lãnh')).toMatchObject({ nameEn: 'Dai Lanh' });
  });

  it('shares no name with the stations of other lines', () => {
    expect(names.filter((n) => otherStations.includes(n))).toEqual([]);
  });
});

describe('an article that names small stations only', () => {
  it('is placed on the section between them', () => {
    expect(at('Sạt lở đường sắt tại khu gian Tân Vinh - Vân Canh', 'Tân Vinh', 'Vân Canh')).toEqual({
      km: 1111, kmEnd: 1123.4, placeVi: 'đoạn ga Tân Vinh – ga Vân Canh', placeEn: 'between Tan Vinh and Van Canh stations',
    });
  });

  it('is placed around the station, up to the next one each way', () => {
    expect(at('Tàu hàng trật bánh gần ga Hoà Duyệt', 'Hoà Duyệt')).toMatchObject({ km: 351.6, kmEnd: 369.6, placeVi: 'khu vực ga Hòa Duyệt' });
  });
});

describe('a name that is on the list twice', () => {
  it('is the one nearest to the other station', () => {
    expect(at('Sạt lở tại khu gian Kà Rôm - Phước Nhơn', 'Kà Rôm', 'Phước Nhơn')).toMatchObject({ km: 1389.7, kmEnd: 1398.4, placeVi: 'đoạn ga Kà Rôm – ga Phước Nhơn' });
    expect(at('Sạt lở tại khu gian Cam Thịnh Đông - Kà Rôm', 'Cam Thịnh Đông', 'Kà Rôm')).toMatchObject({ km: 1372.1, kmEnd: 1382.1 });
  });

  it('is both when it stands alone', () => {
    expect(at('Tàu trật bánh gần ga Kà Rôm', 'Kà Rôm')).toEqual({ km: 1372.1, kmEnd: 1398.4, placeVi: 'khu vực ga Kà Rôm', placeEn: 'near Ka Rom station' });
    expect(at('Tàu trật bánh tại Km 1384+500, ga Kà Rôm', 'Kà Rôm')).toMatchObject({ km: 1384.5, placeVi: 'khu vực ga Kà Rôm' });
  });
});

describe('a km beside small stations', () => {
  const conflicts = (locationQuote: string, stationFrom: string, stationTo: string | null = null) =>
    hasLocationConflict({ ...extraction, locationQuote, stationFrom, stationTo }, line);

  it('contradicts them when it is more than 20 km away', () => {
    expect(conflicts('Sạt lở tại Km 1060+400, khu gian Tân Vinh - Vân Canh.', 'Tân Vinh', 'Vân Canh')).toBe(true);
    expect(conflicts('Sạt lở tại Km 1112+240, khu gian Tân Vinh - Vân Canh.', 'Tân Vinh', 'Vân Canh')).toBe(false);
    expect(conflicts('Km 1143+400, ga Vân Canh', 'Vân Canh')).toBe(false);
    expect(conflicts('Km 1143+401, ga Vân Canh', 'Vân Canh')).toBe(true);
  });
});

describe('"đoạn A - B"', () => {
  it('is a section between two near stations of the line', () => {
    const quote = 'Tàu hàng HH62 khi đến đoạn Hòa Duyệt - Thanh Luyện, xã Đức Liên thì đâm vào xe tải đỗ dọc theo đường sắt.';
    expect(at(quote, 'Hòa Duyệt', 'Thanh Luyện')).toMatchObject({ km: 357.9, kmEnd: 369.6, placeVi: 'đoạn ga Hòa Duyệt – ga Thanh Luyện' });
  });

  it('is one also as "cung đường từ ga A đến ga B"', () => {
    const expected = { km: 1687.6, kmEnd: 1697, placeVi: 'đoạn ga Hố Nai – ga Biên Hòa' };
    expect(at('Cây đổ chắn cung đường từ ga Biên Hoà đến ga Hố Nai', 'Biên Hoà', 'Hố Nai')).toMatchObject(expected);
    expect(at('Cây đổ chắn đoạn từ ga Biên Hoà đến ga Hố Nai', 'Biên Hoà', 'Hố Nai')).toMatchObject(expected);
    expect(at('Cây đổ trên cung đường từ ga Huế đến ga Đà Nẵng', 'Huế', 'Đà Nẵng')).toBeNull();
    expect(at('Khách đi từ ga Biên Hoà đến ga Hố Nai', 'Biên Hoà', 'Hố Nai')).toBeNull();
  });

  it.each([
    ['Đường sắt sạt lở đoạn Huế - Đà Nẵng', 'Huế', 'Đà Nẵng'],
    ['Xe tải lật ở đoạn Hòa Duyệt - Thanh Luyện', 'Hòa Duyệt', 'Thanh Luyện'],
    ['Xe tải lật trên quốc lộ 15 đoạn Hòa Duyệt - Thanh Luyện, gần đường sắt', 'Hòa Duyệt', 'Thanh Luyện'],
  ])('is none in "%s"', (quote, from, to) => {
    expect(at(quote, from, to)).toBeNull();
  });
});
