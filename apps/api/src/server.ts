import { serve } from '@hono/node-server';
import { createDb, migrate } from '@vr/db';
import { createApp } from './app';
import { geminiFromEnv } from './assistant/gemini';
import { loadClock } from './clock';
import { LiveBus } from './live/bus';
import { parsePort } from './port';

const port = parsePort(process.env.PORT);
const db = await createDb();
await migrate(db);

const llm = geminiFromEnv(process.env);
console.log(llm ? `Assistant: Gemini ${process.env.GEMINI_MODEL}` : 'Assistant: disabled (set GEMINI_API_KEY in apps/api/.env)');

const clock = await loadClock(db);
if (clock.demo) console.log(`Demo clock: ${clock.now().toISOString()} at speed ${clock.speed}`);
const bus = new LiveBus();
console.log(process.env.OPS_KEY ? 'Scenario controls: /ops/* enabled' : 'Scenario controls: disabled (set OPS_KEY in apps/api/.env)');

const server = serve({ fetch: createApp(db, { llm, clock, bus, opsKey: process.env.OPS_KEY }).fetch, hostname: '0.0.0.0', port }, (info) => {
  console.log(`API listening on http://${info.address}:${info.port}`);
});

// PGlite is single-process and file-backed: close it cleanly so the data dir is not left locked or torn.
let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, closing`);
  bus.close(); // ends every live stream, so none holds the server or reads the DB after it closes
  server.close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await db.$client.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
