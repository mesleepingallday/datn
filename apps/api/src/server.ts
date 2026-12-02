import { serve } from '@hono/node-server';
import { createDb, migrate } from '@vr/db';
import { createApp } from './app';
import { geminiFromEnv } from './assistant/gemini';
import { parsePort } from './port';

const port = parsePort(process.env.PORT);
const db = await createDb();
await migrate(db);

const llm = geminiFromEnv(process.env);
console.log(llm ? `Assistant: Gemini ${process.env.GEMINI_MODEL}` : 'Assistant: disabled (set GEMINI_API_KEY in apps/api/.env)');

const server = serve({ fetch: createApp(db, { llm }).fetch, hostname: '0.0.0.0', port }, (info) => {
  console.log(`API listening on http://${info.address}:${info.port}`);
});

// PGlite is single-process and file-backed: close it cleanly so the data dir is not left locked or torn.
let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, closing`);
  server.close();
  await db.$client.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
