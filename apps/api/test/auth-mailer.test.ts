import { inspect } from 'node:util';
import { expect, it } from 'vitest';
import { gmailMailer } from '../src/auth/mailer';

it('an error of the mail server does not carry the address of the recipient', async () => {
  const refusal = Object.assign(new Error("Can't send mail - all recipients were rejected: 550 <an@example.com> unknown"), {
    code: 'EENVELOPE',
    responseCode: 550,
    rejected: ['an@example.com'],
  });
  const mailer = gmailMailer('app@example.com', 'secret', undefined, { sendMail: () => Promise.reject(refusal) });
  const err = await mailer.send({ to: 'an@example.com', subject: 's', text: 't', html: 'h' }).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Error);
  expect(inspect(err, { depth: 5 })).not.toContain('an@example.com');
  expect((err as Error).message).toContain('EENVELOPE 550');
});
