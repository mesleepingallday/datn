import { serve } from '@hono/node-server';
import { createDb, migrate } from '@vr/db';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 3000);
const db = await createDb();
await migrate(db);

serve({ fetch: createApp(db).fetch, hostname: '0.0.0.0', port }, (info) => {
  console.log(`API listening on http://${info.address}:${info.port}`);
});
