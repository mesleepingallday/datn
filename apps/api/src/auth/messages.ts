export type Lang = 'vi' | 'en';
export type CodePurpose = 'email-verification' | 'forget-password';

export function langFrom(header: string | null | undefined): Lang {
  return header?.trim().toLowerCase().startsWith('en') ? 'en' : 'vi';
}

const text = {
  vi: {
    'email-verification': {
      subject: 'Mã xác minh email của bạn',
      lead: 'Mã xác minh email của bạn là:',
      tail: 'Mã hết hạn sau 10 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.',
    },
    'forget-password': {
      subject: 'Mã đặt lại mật khẩu',
      lead: 'Mã đặt lại mật khẩu của bạn là:',
      tail: 'Mã hết hạn sau 10 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này; mật khẩu của bạn không thay đổi.',
    },
    existing: {
      subject: 'Bạn đã có tài khoản',
      body: 'Có người vừa thử tạo tài khoản bằng email này, nhưng bạn đã có tài khoản rồi. Hãy đăng nhập, hoặc chọn Quên mật khẩu nếu cần. Nếu không phải bạn, hãy bỏ qua email này.',
    },
  },
  en: {
    'email-verification': {
      subject: 'Your email verification code',
      lead: 'Your email verification code is:',
      tail: "The code expires in 10 minutes. If you didn't ask for it, ignore this email.",
    },
    'forget-password': {
      subject: 'Your password reset code',
      lead: 'Your password reset code is:',
      tail: "The code expires in 10 minutes. If you didn't ask for it, ignore this email; your password is unchanged.",
    },
    existing: {
      subject: 'You already have an account',
      body: "Someone just tried to create an account with this email, but you already have one. Log in, or choose Forgot password if you need to. If it wasn't you, ignore this email.",
    },
  },
} as const;

export function codeEmail(lang: Lang, purpose: CodePurpose, code: string) {
  const t = text[lang][purpose];
  return {
    subject: t.subject,
    text: `${t.lead} ${code}\n\n${t.tail}`,
    html: `<p>${t.lead}</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">${code}</p><p>${t.tail}</p>`,
  };
}

export function existingAccountEmail(lang: Lang) {
  const t = text[lang].existing;
  return { subject: t.subject, text: t.body, html: `<p>${t.body}</p>` };
}

const sms = {
  vi: (code: string) => `Ma xac minh Tra cuu Duong sat: ${code}. Het han sau 5 phut.`,
  en: (code: string) => `Tra cuu Duong sat verification code: ${code}. Expires in 5 minutes.`,
} as const;

/** ASCII only, so it fits one SMS segment. */
export function phoneCodeSms(lang: Lang, code: string): string {
  return sms[lang](code);
}
