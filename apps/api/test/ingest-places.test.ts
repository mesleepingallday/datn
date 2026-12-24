import { describe, expect, it } from 'vitest';
import { resolveLocation } from '../src/ingest/location';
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
