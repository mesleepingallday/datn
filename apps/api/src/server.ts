import { serve } from '@hono/node-server';
import { createDb, migrate } from '@vr/db';
import { AuthConfigError, createAuth, safetySwitches } from './auth/auth';
import { parseAdminEmails, parseWebOrigins } from './auth/env';
import { mailerFromEnv } from './auth/mailer';
import { smsFromEnv } from './auth/sms';
import { createApp } from './app';
import { geminiFromEnv } from './assistant/gemini';
import { loadClock } from './clock';
import { createFetchText } from './ingest/http';
import { newsJob, newsModel, parseNewsMode, parseSwitch, timetableJob } from './ingest/jobs';
import { createIngestRunner, type Job } from './ingest/runner';
import { SOURCES } from './ingest/sources';
import { LiveBus } from './live/bus';
import { createLiveService } from './live/service';
import { parsePort } from './port';

const port = parsePort(process.env.PORT);
const db = await createDb();
await migrate(db);

const llm = geminiFromEnv(process.env);
console.log(llm ? `Assistant: Gemini ${process.env.GEMINI_MODEL}` : 'Assistant: disabled (set GEMINI_API_KEY in apps/api/.env)');

const env = process.env;
const webOrigins = parseWebOrigins(env);
for (const name of safetySwitches(env).ignored) {
  console.warn(`!!! WARNING: ${name} is IGNORED outside local development / tests (NODE_ENV=${env.NODE_ENV ?? 'unset'}). Remove it from the environment.`);
}
let auth: ReturnType<typeof createAuth> | null = null;
const mailer = mailerFromEnv(env);
if (!mailer) {
  console.log('Accounts: disabled (no way to send email: set GMAIL_USER and GMAIL_APP_PASSWORD in apps/api/.env). /api/auth/* answers 503 AUTH_NOT_CONFIGURED');
} else {
  try {
    const sms = smsFromEnv(env);
    auth = createAuth(db, { mailer, ...(sms ? { sms } : {}), env, webOrigins });
    console.log(env.GMAIL_USER && env.GMAIL_APP_PASSWORD ? 'Accounts: enabled, email via Gmail SMTP' : 'Accounts: enabled, codes printed to the console (DEV ONLY)');
    console.log(
      env.SMS_ENDPOINT
        ? 'Phone sign-in: enabled, SMS via SMS_ENDPOINT'
        : sms
          ? 'Phone sign-in: enabled, codes printed to the console (DEV ONLY)'
          : 'Phone sign-in: disabled (set SMS_ENDPOINT and SMS_TOKEN in apps/api/.env). /api/auth/phone-number/* answers 503 SMS_UNAVAILABLE',
    );
    console.log(env.GOOGLE_WEB_CLIENT_ID ? 'Google sign-in: enabled' : 'Google sign-in: disabled (set GOOGLE_WEB_CLIENT_ID in apps/api/.env)');
  } catch (err) {
    if (!(err instanceof AuthConfigError)) throw err;
    console.log(`Accounts: disabled (${err.message})`);
  }
}

const clock = await loadClock(db);
if (clock.demo) console.log(`Demo clock: ${clock.now().toISOString()} at speed ${clock.speed}`);
const bus = new LiveBus();
console.log(process.env.OPS_KEY ? 'Scenario controls: /ops/* enabled' : 'Scenario controls: disabled (set OPS_KEY in apps/api/.env)');

const adminEmails = parseAdminEmails(env);
console.log(adminEmails.length > 0 ? `Admin page: http://localhost:${port}/admin` : 'Admin page: disabled (set ADMIN_EMAILS in apps/api/.env)');

const live = createLiveService(db, { now: () => clock.now(), clock });
const realNow = () => new Date();
const fetchText = createFetchText();
const jobs: Job[] = [];
if (parseSwitch('INGEST_TIMETABLE', env.INGEST_TIMETABLE)) {
  jobs.push(timetableJob({ db, fetchText, now: realNow, clock, live }));
  console.log('Timetable sync: enabled');
} else console.log('Timetable sync: disabled (set INGEST_TIMETABLE=on in apps/api/.env)');

const newsMode = parseNewsMode(env.INGEST_NEWS);
const newsLlm = geminiFromEnv({ ...env, GEMINI_MODEL: newsModel(env) });
if (newsMode === 'off') console.log('Incident news: disabled (set INGEST_NEWS=shadow or on in apps/api/.env)');
else if (!newsLlm) console.log(`Incident news: disabled (INGEST_NEWS=${newsMode} needs GEMINI_API_KEY in apps/api/.env to read the articles)`);
else {
  for (const source of SOURCES) {
    if (source.kind !== 'timetable') jobs.push(newsJob({ source, db, fetchText, llm: newsLlm, mode: newsMode, now: realNow, clock, live, bus }));
  }
  console.log(`Incident news: ${newsMode === 'on' ? 'enabled, published automatically' : 'shadow (nothing is published)'}, read by Gemini ${newsModel(env)}`);
}
const ingest = createIngestRunner({ db, jobs, now: realNow });
ingest.start();

const server = serve({ fetch: createApp(db, { llm, clock, live, ingest, publishesNews: newsMode === 'on' && newsLlm !== null, bus, opsKey: process.env.OPS_KEY, auth, webOrigins, admin: { emails: adminEmails }, publicBase: env.PUBLIC_BASE_URL || env.BETTER_AUTH_URL || null }).fetch, hostname: '0.0.0.0', port }, (info) => {
  console.log(`API listening on http://${info.address}:${info.port}`);
});

/**
 * `tsx watch` kills the process after 5 s. A news sync ends after the article in progress. One that takes
 * longer can be cut off: it is published whole or not at all, and one not finished waits for the next sync.
 */
const STOP_MS = 4_000;

// PGlite is single-process and file-backed: close it cleanly so the data dir is not left locked or torn.
let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, closing`);
  bus.close(); // ends every live stream, so none holds the server or reads the DB after it closes
  server.close();
  await Promise.race([ingest.stop(), new Promise((resolve) => setTimeout(resolve, STOP_MS))]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await db.$client.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
