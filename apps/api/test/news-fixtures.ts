import type { NetworkStation } from '@vr/core';
import type { Extraction } from '../src/ingest/news-extract';

const station = (code: string, nameVi: string, nameEn: string, km: number, aliases: string[] = []): NetworkStation => ({
  code, nameVi, nameEn, km, aliases, province: '', lat: 0, lng: 0, facilities: [],
});

/** Part of the North-South line, at its real km. */
export const line: NetworkStation[] = [
  station('HNO', 'Hà Nội', 'Ha Noi', 0, ['HN', 'Hanoi', 'Ha Noi']),
  station('PLY', 'Phủ Lý', 'Phu Ly', 56),
  station('CSY', 'Chợ Sy', 'Cho Sy', 279),
  station('VIN', 'Vinh', 'Vinh', 319, ['Vinh']),
  station('YTR', 'Yên Trung', 'Yen Trung', 340),
  station('DLE', 'Đồng Lê', 'Dong Le', 436),
  station('DHA', 'Đông Hà', 'Dong Ha', 622),
  station('HUE', 'Huế', 'Hue', 688, ['Hue']),
  station('DNA', 'Đà Nẵng', 'Da Nang', 791, ['DN', 'Danang']),
  station('TKY', 'Tam Kỳ', 'Tam Ky', 865),
  station('DTR', 'Diêu Trì', 'Dieu Tri', 1096),
  station('THA', 'Tuy Hoà', 'Tuy Hoa', 1198),
  station('GIA', 'Giã', 'Gia', 1254),
  station('BHO', 'Biên Hòa', 'Bien Hoa', 1697),
  station('SGO', 'Sài Gòn', 'Sai Gon', 1726, ['SG', 'Saigon', 'TP HCM', 'Hồ Chí Minh']),
];

/** Stations that only other lines have. */
export const otherStations = ['Quy Nhơn', 'Phan Thiết', 'Gia Lâm', 'Lào Cai'];

/** A landslide at Km 750+200 between Huế and Đà Nẵng, with SE1 45 minutes late. */
export const extraction: Extraction = {
  isCurrentIncident: true,
  disruptsTrains: true,
  line: 'north_south',
  kind: 'landslide',
  stage: 'handling',
  occurredOn: '2026-12-22',
  stationFrom: 'Huế',
  stationTo: 'Đà Nẵng',
  locationQuote: 'Km 750+200, đoạn ga Huế - ga Đà Nẵng',
  stageQuote: 'Lực lượng chức năng đang khắc phục',
  trains: [{ code: 'SE1', delayQuote: 'Tàu SE1 chậm 45 phút' }],
};
