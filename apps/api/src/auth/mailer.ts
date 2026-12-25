import nodemailer from 'nodemailer';
import { isLocalDev, type Env } from './env';

export type Mail = { to: string; subject: string; text: string; html: string };

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Mail could not be sent. Without the server's own words, which repeat the recipient's address: this reaches the log. */
export class MailSendError extends Error {
  constructor(cause: unknown) {
    const { code, responseCode } = (cause ?? {}) as { code?: unknown; responseCode?: unknown };
    super(`Mail was not sent (${[code, responseCode].filter((x) => typeof x === 'string' || typeof x === 'number').join(' ') || 'unknown error'})`);
  }
}

type Transport = { sendMail(mail: object): Promise<unknown> };

const gmailTransport = (user: string, pass: string): Transport =>
  nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } });

export function gmailMailer(
  user: string,
  appPassword: string,
  fromName = 'Tra cứu Đường sắt',
  transport: Transport = gmailTransport(user, appPassword),
): Mailer {
  return {
    async send({ to, subject, text, html }) {
      try {
        await transport.sendMail({ from: { name: fromName, address: user }, to, subject, text, html });
      } catch (err) {
        throw new MailSendError(err);
      }
    },
  };
}

/** Development only: prints the mail, code included, to the console. */
export function devConsoleMailer(log: (line: string) => void = console.log): Mailer {
  return {
    async send({ to, subject, text }) {
      log(`[mail DEV ONLY] to=${to} subject="${subject}"\n${text}\n(DEV ONLY: never shipped outside NODE_ENV=development)`);
    },
  };
}

/** Collects mail in memory, for tests. */
export class MemoryMailer implements Mailer {
  readonly sent: Mail[] = [];
  async send(mail: Mail): Promise<void> {
    this.sent.push(mail);
  }
  /** The latest 6-digit code sent to `to`, or null. */
  lastCode(to: string): string | null {
    const mail = [...this.sent].reverse().find((m) => m.to === to);
    return mail?.text.match(/\b\d{6}\b/)?.[0] ?? null;
  }
}

/** SMTP when configured, else the console on a local dev machine, else null (accounts stay disabled). */
export function mailerFromEnv(env: Env): Mailer | null {
  if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) return gmailMailer(env.GMAIL_USER, env.GMAIL_APP_PASSWORD, env.MAIL_FROM_NAME || undefined);
  if (isLocalDev(env)) return devConsoleMailer();
  return null;
}
