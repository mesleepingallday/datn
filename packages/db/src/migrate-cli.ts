import { createDb, migrate } from './client';

const db = await createDb();
try {
  await migrate(db);
  console.log('migrations applied');
} finally {
  await db.$client.close();
}
