import type { LocalDate } from '@vr/core';
import { z } from 'zod';
import type { FetchText } from '../ingest/http';

/** The JSON behind the official timetable and fare page. */
const HOST = 'k.vnticketonline.vn';

export type SourceTrain = {
  /** Belongs to one train, date and leg. */
  id: number;
  trainCode: string;
  serviceDate: LocalDate;
  departLocal: string;
  arriveLocal: string;
};
export type SourceFare = { name: string; priceThousand: number };
export type FareSource = {
  /** Trains leaving `from` for `to` on the boarding date `date`. */
  trains(date: LocalDate, from: string, to: string): Promise<SourceTrain[]>;
  fares(id: number, from: string): Promise<SourceFare[]>;
};

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T/)
  .transform((s) => s.slice(0, 10));
const time = z.string().regex(/^\d{2}:\d{2}$/);
const trainList = z.array(
  z.object({ Id: z.number().int(), MacTau: z.string().min(1), NgayXP: day, NgayDi: day, GioDi: time, NgayDen: day, GioDen: time }),
);
const oneTrain = z.object({ BangGiaVes: z.array(z.object({ TenLoaiCho: z.string(), GiaVe: z.number() })).nullable() });

export function createFareSource(fetchText: FetchText): FareSource {
  const get = async (path: string, params: Record<string, string>): Promise<unknown> =>
    JSON.parse(await fetchText(`https://${HOST}/api/GTGV/${path}?${new URLSearchParams(params)}`, [HOST]));

  return {
    async trains(date, from, to) {
      const list = trainList.parse(await get('LoadDmTau', { ngayDi: date, maGaDi: from, maGaDen: to }));
      return list.map((t) => ({
        id: t.Id,
        trainCode: t.MacTau,
        serviceDate: t.NgayXP,
        departLocal: `${t.NgayDi} ${t.GioDi}`,
        arriveLocal: `${t.NgayDen} ${t.GioDen}`,
      }));
    },
    async fares(id, from) {
      const { BangGiaVes } = oneTrain.parse(await get('LoadOneTau', { tauId: String(id), maGaDi: from }));
      return (BangGiaVes ?? []).map((b) => ({ name: b.TenLoaiCho, priceThousand: b.GiaVe }));
    },
  };
}
