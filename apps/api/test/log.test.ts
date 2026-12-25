import { banAccount, createDb, listAccounts, migrate, user, type Db } from '@vr/db';
import { format, inspect } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { loggable } from '../src/log';

let db: Db;
beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await db.insert(user).values({ id: 'lan', name: 'Lan', email: 'lan@example.com', phoneNumber: '+84912345678' });
}, 30_000);

const thrown = async (run: () => Promise<unknown>): Promise<unknown> => run().then(() => expect.unreachable(), (err: unknown) => err);
/** What `console.error` prints. */
const printed = (err: unknown) => format(loggable(err));

describe('loggable', () => {
  it('leaves the values out of a query that broke a unique constraint', async () => {
    const err = await thrown(() => db.insert(user).values({ id: 'x', name: 'Secret Name', email: 'lan@example.com' }));
    expect(inspect(err, { depth: 10 })).toMatch(/Secret Name[^]*Key \(email\)=\(lan@example\.com\)/); // what must not be printed

    const text = printed(err);
    expect(text).not.toMatch(/Secret Name|example\.com/);
    expect(text).toMatch(/^Failed query: insert into "user" \(.*values \(\$1, \$2/);
    expect(text).toContain('duplicate key value violates unique constraint "user_email_unique"');
    expect(text).toContain('23505');
    expect(text).toContain('log.test.ts'); // the stack
  });

  it('leaves out a value that the driver repeats in its message', async () => {
    // The second value looks like the end of one and a line of the stack.
    for (const secret of ['secret-text', 'a "secret"\n    at secret (secret.ts:1:1)']) {
      const text = printed(await thrown(() => db.$client.query('select $1::text::timestamptz', [secret])));
      expect(text).not.toContain('secret');
      expect(text).toContain('Failed query: select $1::text::timestamptz');
      expect(text).toContain('invalid input syntax for type timestamp with time zone');
    }
  });

  it('leaves the values out when the values look like a line of the stack', async () => {
    const reason = 'x\n    at secret (secret.ts:1:1)\u0000';
    const text = printed(await thrown(() => banAccount(db, 'lan', reason, { actorId: 'a', actorEmail: 'boss@example.com', at: new Date() })));
    expect(text).not.toMatch(/secret|example\.com/);
    expect(text).toContain('invalid byte sequence');
  });

  it('looks for a failed query in the causes too', async () => {
    const cause = await thrown(() => listAccounts(db, { search: 'secret\u0000', limit: 1, offset: 0, now: new Date() }));
    const text = printed(new Error('could not list', { cause }));
    expect(text).toContain('could not list');
    expect(text).toContain('Failed query: select');
    expect(text).not.toContain('secret');
  });

  it("leaves the values out of the text of Drizzle's message", async () => {
    const { message } = (await thrown(() => listAccounts(db, { search: 'secret\u0000', limit: 1, offset: 0, now: new Date() }))) as Error;
    expect(message).toContain('secret');
    expect(loggable(message)).toMatch(/^Failed query: select[^]*\$1/);
    expect(loggable(message)).not.toMatch(/secret|params/);
  });

  it('keeps every other error as it is', () => {
    for (const err of [new Error('x', { cause: new Error('y') }), new TypeError('z'), 'text', undefined, null]) expect(loggable(err)).toBe(err);
  });
});
