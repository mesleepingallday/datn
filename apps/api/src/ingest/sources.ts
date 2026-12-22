import type { SourceKind } from '@vr/db';

export type Source = {
  id: string;
  name: string;
  kind: SourceKind;
  url: string;
  /** The only hostnames a fetch for this source may reach, redirects included. */
  hosts: readonly string[];
  /** How often to poll it. */
  everyMs: number;
};

const MINUTE = 60_000;
const RSS_EVERY = 10 * MINUTE;

const withWww = (host: string) => [host, `www.${host}`];

export const SOURCES: readonly Source[] = [
  {
    id: 'giotaugiave',
    name: 'Giờ tàu, giá vé (ĐSVN)',
    kind: 'timetable',
    // A base URL: the timetable sync appends /L and /C.
    url: 'https://giotaugiave.dsvn.vn/api/banggiotau',
    hosts: ['giotaugiave.dsvn.vn'],
    everyMs: 6 * 60 * MINUTE,
  },
  { id: 'tuoitre', name: 'Tuổi Trẻ', kind: 'rss', url: 'https://tuoitre.vn/rss/thoi-su.rss', hosts: withWww('tuoitre.vn'), everyMs: RSS_EVERY },
  { id: 'vnexpress', name: 'VnExpress', kind: 'rss', url: 'https://vnexpress.net/rss/thoi-su.rss', hosts: withWww('vnexpress.net'), everyMs: RSS_EVERY },
  { id: 'baochinhphu', name: 'Báo Chính phủ', kind: 'rss', url: 'https://baochinhphu.vn/rss', hosts: withWww('baochinhphu.vn'), everyMs: RSS_EVERY },
  { id: 'vr', name: 'Đường sắt Việt Nam', kind: 'html', url: 'https://vr.com.vn/', hosts: withWww('vr.com.vn'), everyMs: 30 * MINUTE },
];

export const TIMETABLE_SOURCE = SOURCES.find((s) => s.kind === 'timetable')!;
