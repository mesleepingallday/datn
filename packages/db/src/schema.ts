import { MAIN_LINE_ID, type IncidentKind, type IncidentStage } from '@vr/core';
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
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
  uniqueIndex,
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

export const railLines = pgTable('rail_lines', {
  id: text('id').primaryKey(),
  /** The order lines are listed in. */
  seq: integer('seq').notNull(),
  nameVi: text('name_vi').notNull(),
  nameEn: text('name_en').notNull(),
  shortVi: text('short_vi').notNull(),
  shortEn: text('short_en').notNull(),
  kmMarkers: boolean('km_markers').notNull(),
  /** `YYYY-MM-DD` */
  timetableDate: text('timetable_date'),
});

/** The stations of each line, with their km on it. A station can be on several lines. */
export const lineStations = pgTable(
  'line_stations',
  {
    lineId: text('line_id').notNull().references(() => railLines.id),
    stationCode: text('station_code').notNull().references(() => stations.code),
    km: doublePrecision('km').notNull(),
  },
  (t) => [primaryKey({ columns: [t.lineId, t.stationCode] })],
);

/** `thongnhat`: the North–South table, kept up to date by the sync. `network`: every other train, as captured. */
export type TrainSource = 'thongnhat' | 'network';

export const trains = pgTable('trains', {
  code: text('code').primaryKey(),
  nameVi: text('name_vi').notNull(),
  nameEn: text('name_en').notNull(),
  /** The letters of its code, such as 'SE' or 'HĐ'. */
  type: text('type').notNull(),
  /** 7-bit mask, bit 0 = Monday. */
  operatingDays: smallint('operating_days').notNull().default(127),
  lineId: text('line_id').notNull().default(MAIN_LINE_ID).references(() => railLines.id),
  source: text('source').$type<TrainSource>().notNull().default('thongnhat'),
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

// Data sources that ingestion reads, and what it read from them.

export type SourceKind = 'timetable' | 'rss' | 'html';

export const sources = pgTable('sources', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  kind: text('kind').$type<SourceKind>().notNull(),
  url: text('url').notNull(),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true, mode: 'date' }),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true, mode: 'date' }),
  lastError: text('last_error'),
  /** Failed attempts in a row. */
  failures: integer('failures').notNull().default(0),
});

/** History of fetched timetables. The one in use is in `trains` and `train_stops`. */
export const timetableVersions = pgTable(
  'timetable_versions',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id').notNull().references(() => sources.id),
    contentHash: text('content_hash').notNull(),
    status: text('status').$type<'candidate' | 'active' | 'superseded' | 'rejected'>().notNull(),
    /** Null when the response was not JSON. */
    raw: jsonb('raw').$type<unknown>(),
    /** Null for the first version. */
    diff: jsonb('diff').$type<unknown>(),
    rejectReason: text('reject_reason'),
    fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (t) => [uniqueIndex('timetable_versions_one_active_idx').on(t.status).where(sql`${t.status} = 'active'`)],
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
  origin: text('origin').$type<'scenario' | 'news'>().notNull().default('scenario'),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
  retractedAt: timestamp('retracted_at', { withTimezone: true, mode: 'date' }),
});

/** One article found at a source, and what ingestion did with it. The article text is not stored. */
export const newsItems = pgTable('news_items', {
  id: text('id').primaryKey(),
  sourceId: text('source_id').notNull().references(() => sources.id),
  url: text('url').notNull().unique(),
  title: text('title').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
  /** True when the source gives a date but no time of day. */
  dateOnly: boolean('date_only').notNull().default(false),
  contentHash: text('content_hash'),
  status: text('status').$type<'pending' | 'rejected' | 'shadow' | 'published' | 'failed'>().notNull(),
  /** Why the item was published or rejected. */
  reason: text('reason'),
  /** Extracted fields with short quotes. */
  extraction: jsonb('extraction').$type<unknown>(),
  attempts: integer('attempts').notNull().default(0),
  incidentId: text('incident_id').references(() => incidents.id, { onDelete: 'set null' }),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true, mode: 'date' }).notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true, mode: 'date' }),
});

export const incidentUpdates = pgTable('incident_updates', {
  id: text('id').primaryKey(),
  incidentId: text('incident_id').notNull().references(() => incidents.id, { onDelete: 'cascade' }),
  at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
  stage: text('stage').$type<IncidentStage>().notNull(),
  messageVi: text('message_vi').notNull(),
  messageEn: text('message_en').notNull(),
  expectedClearAt: timestamp('expected_clear_at', { withTimezone: true, mode: 'date' }),
  newsItemId: text('news_item_id').references(() => newsItems.id, { onDelete: 'set null' }),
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
    newsItemId: text('news_item_id').references(() => newsItems.id, { onDelete: 'set null' }),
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

export const linePoints = pgTable(
  'line_points',
  {
    lineId: text('line_id').notNull().default(MAIN_LINE_ID).references(() => railLines.id),
    seq: integer('seq').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    km: doublePrecision('km').notNull(),
  },
  (t) => [primaryKey({ columns: [t.lineId, t.seq] })],
);

// --- Accounts (Better Auth). Property names match Better Auth's model fields; columns are snake_case. ---

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  /** E.164 (+84...) once proven by an SMS code; set only by the phone-number plugin. */
  phoneNumber: text('phone_number').unique(),
  phoneNumberVerified: boolean('phone_number_verified').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  /** This and the ban fields are those of Better Auth's admin plugin. */
  role: text('role'),
  banned: boolean('banned').default(false),
  banReason: text('ban_reason'),
  /** Null for a ban without an end. */
  banExpires: timestamp('ban_expires', { withTimezone: true }),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    impersonatedBy: text('impersonated_by'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('session_user_id_idx').on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    /** Argon2id hash for the email-and-password provider; null for social providers. */
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('account_user_id_idx').on(t.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
);

/** Better Auth's database-backed rate limiter. */
export const rateLimit = pgTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

/**
 * One row per auth code actually sent (email or SMS). Used to cap sends per destination.
 * `destinationHash` is a keyed hash, so the table holds no email address or phone number.
 */
export const authCodeLog = pgTable(
  'auth_code_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    destinationHash: text('destination_hash').notNull(),
    channel: text('channel').notNull(),
    purpose: text('purpose').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('auth_code_log_destination_sent_idx').on(t.destinationHash, t.sentAt)],
);

// Administration.

/** What administrators did. No foreign keys: an entry outlives the account it is about. */
export const adminAudit = pgTable(
  'admin_audit',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
    actorId: text('actor_id').notNull(),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    /** Masked: the log holds no address or number of a user. */
    targetLabel: text('target_label'),
    detail: jsonb('detail').$type<Record<string, string | number>>().notNull().default({}),
  },
  (t) => [index('admin_audit_target_idx').on(t.targetType, t.targetId)],
);
