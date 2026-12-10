import type { IncidentKind, IncidentStage } from '@vr/core';
import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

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

// Live status. No foreign keys to trains/stations/train_stops: seedDataset
// rewrites those, so codes are stored as plain text.

export const incidents = pgTable('incidents', {
  id: text('id').primaryKey(),
  kind: text('kind').$type<IncidentKind>().notNull(),
  /** Metres from Hà Nội along the line. */
  kmM: integer('km_m').notNull(),
  kmEndM: integer('km_end_m'),
  titleVi: text('title_vi').notNull(),
  titleEn: text('title_en').notNull(),
  placeVi: text('place_vi').notNull(),
  placeEn: text('place_en').notNull(),
  announcedAt: timestamp('announced_at', { withTimezone: true, mode: 'date' }).notNull(),
  scenarioId: text('scenario_id'),
});

export const incidentUpdates = pgTable('incident_updates', {
  id: text('id').primaryKey(),
  incidentId: text('incident_id').notNull().references(() => incidents.id, { onDelete: 'cascade' }),
  at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
  stage: text('stage').$type<IncidentStage>().notNull(),
  messageVi: text('message_vi').notNull(),
  messageEn: text('message_en').notNull(),
  expectedClearAt: timestamp('expected_clear_at', { withTimezone: true, mode: 'date' }),
});

export const runEvents = pgTable(
  'run_events',
  {
    id: text('id').primaryKey(),
    trainCode: text('train_code').notNull(),
    /** `YYYY-MM-DD` */
    serviceDate: text('service_date').notNull(),
    at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
    kind: text('kind').$type<'delay' | 'stop' | 'resume'>().notNull(),
    delayMin: integer('delay_min'),
    incidentId: text('incident_id').references(() => incidents.id, { onDelete: 'cascade' }),
    expectedResumeAt: timestamp('expected_resume_at', { withTimezone: true, mode: 'date' }),
    scenarioId: text('scenario_id'),
  },
  (t) => [index('run_events_run_idx').on(t.trainCode, t.serviceDate), index('run_events_at_idx').on(t.at)],
);

export const demoClock = pgTable('demo_clock', {
  /** Always 1. */
  id: smallint('id').primaryKey(),
  anchorReal: timestamp('anchor_real', { withTimezone: true, mode: 'date' }).notNull(),
  anchorDemo: timestamp('anchor_demo', { withTimezone: true, mode: 'date' }).notNull(),
  speed: doublePrecision('speed').notNull().default(1),
});

export const linePoints = pgTable('line_points', {
  seq: integer('seq').primaryKey(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  km: doublePrecision('km').notNull(),
});
