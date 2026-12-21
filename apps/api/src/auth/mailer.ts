import nodemailer from 'nodemailer';

export type Mail = { to: string; subject: string; text: string; html: string };

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Thrown when no way to send mail is configured. */
export class EmailUnavailableError extends Error {
  readonly code = 'EMAIL_UNAVAILABLE';
  constructor() {
    super('Email sending is not configured: set GMAIL_USER and GMAIL_APP_PASSWORD in apps/api/.env');
  }
}

export function gmailMailer(user: string, appPassword: string, fromName = 'Tra cứu Đường sắt'): Mailer {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass: appPassword },
  });
  return {
    async send({ to, subject, text, html }) {
      await transport.sendMail({ from: { name: fromName, address: user }, to, subject, text, html });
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

export function unavailableMailer(): Mailer {
  return {
    async send() {
      throw new EmailUnavailableError();
    },
  };
}

type Env = Record<string, string | undefined>;

/** SMTP when configured, else the console in development, else a mailer that fails every send. */
export function mailerFromEnv(env: Env): Mailer {
  if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) return gmailMailer(env.GMAIL_USER, env.GMAIL_APP_PASSWORD, env.MAIL_FROM_NAME || undefined);
  if (env.NODE_ENV === 'development') return devConsoleMailer();
  return unavailableMailer();
}
