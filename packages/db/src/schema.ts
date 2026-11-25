import { doublePrecision, integer, jsonb, pgTable, primaryKey, real, smallint, text } from 'drizzle-orm/pg-core';

export const stations = pgTable('stations', {
  code: text('code').primaryKey(),
  nameVi: text('name_vi').notNull(),
  nameEn: text('name_en').notNull(),
  /** Lowercase, no diacritics. Stored as given; the seed fills it. */
  nameSearch: text('name_search').notNull(),
  province: text('province').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  facilities: jsonb('facilities').$type<string[]>().notNull().default([]),
  /** Other names users type for the station (e.g. "Saigon", "TP HCM"). */
  aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
});

export const trains = pgTable('trains', {
  code: text('code').primaryKey(),
  nameVi: text('name_vi').notNull(),
  nameEn: text('name_en').notNull(),
  /** 'SE' | 'TN' */
  type: text('type').notNull(),
  /** 7-bit mask, bit 0 = Monday. */
  operatingDays: smallint('operating_days').notNull().default(127),
});

export const trainStops = pgTable(
  'train_stops',
  {
    trainCode: text('train_code').notNull().references(() => trains.code),
    seq: integer('seq').notNull(),
    stationCode: text('station_code').notNull().references(() => stations.code),
    dayOffset: smallint('day_offset').notNull(),
    arrMin: smallint('arr_min'),
    depMin: smallint('dep_min'),
    km: real('km').notNull(),
  },
  (t) => [primaryKey({ columns: [t.trainCode, t.seq] })],
);
