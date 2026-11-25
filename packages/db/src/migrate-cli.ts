import { createDb, migrate } from './client';

const db = await createDb();
await migrate(db);
console.log('migrations applied');
process.exit(0);
