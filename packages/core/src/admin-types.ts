import type { Iso } from './live-types';

/** The signed-in operator, from `GET /admin/api/me`. */
export type AdminMeDto = { name: string; email: string };

export type SignInMethod = 'password' | 'google' | 'phone';

export type AdminAccountDto = {
  id: string;
  name: string;
  /** Null for a phone-only account. */
  email: string | null;
  emailVerified: boolean;
  /** E.164. */
  phone: string | null;
  methods: SignInMethod[];
  /** Those not expired. */
  sessions: number;
  /** Up to a day behind: a session in use is renewed at most once a day. */
  lastActiveAt: Iso | null;
  createdAt: Iso;
  ban: { reason: string | null } | null;
  /** An operator's account: a ban on it can be lifted, and nothing else can be done to it. */
  isAdmin: boolean;
};

/** `GET /admin/api/accounts`. `total` counts every match. */
export type AdminAccountPageDto = { accounts: AdminAccountDto[]; total: number; page: number; pageSize: number };

export type AuditAction = 'account.revoke_sessions' | 'account.ban' | 'account.unban' | 'account.delete';

export type AuditEntryDto = {
  id: number;
  at: Iso;
  actorEmail: string;
  action: AuditAction;
  /** `label` is masked. */
  target: { type: string; id: string; label: string } | null;
  detail: Record<string, string | number>;
};

/** `GET /admin/api/audit`, newest first. `nextBefore` is the `before` of the next page, null at the end. */
export type AuditPageDto = { entries: AuditEntryDto[]; nextBefore: number | null };

/** Something the operator should deal with. */
export type AttentionDto =
  | { kind: 'no_timetable' }
  /** `since`: the real time the clock was set. */
  | { kind: 'demo_clock'; demoNow: Iso; since: Iso }
  | { kind: 'source_failing'; sourceId: string; name: string; failures: number; lastError: string | null; lastAttemptAt: Iso | null }
  | { kind: 'source_stale'; sourceId: string; name: string; lastSuccessAt: Iso }
  | { kind: 'timetable_rejected'; reason: string | null; lastSeenAt: Iso };

/** What the overview reads, each on its own. `timetable`: which version is in use, and which was refused. */
export type OverviewPart = 'trains' | 'live' | 'sources' | 'timetable' | 'audit';

/** `GET /admin/api/overview`. */
export type AdminOverviewDto = {
  /** In the order of `AttentionDto`. */
  attention: AttentionDto[];
  /** Runs on the line and active incidents; null when they could not be read. */
  live: { onLine: number; delayed: number; stopped: number; incidents: number } | null;
  /** The timetable, and any other source that is on. */
  sources: { id: string; name: string; enabled: boolean; lastSuccessAt: Iso | null }[];
  /** The latest 5. */
  recent: AuditEntryDto[];
  /** The parts that could not be read. While there are any, an empty `attention` does not mean that all is well. */
  unreadable: OverviewPart[];
};
