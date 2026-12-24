import { describe, expect, it } from 'vitest';
import { confirmsAccount, formatVnPhone, isPlaceholderEmail, maskEmail, normalizeVnPhone } from '../src/index';

describe('normalizeVnPhone', () => {
  it.each(['0912345678', '84912345678', '+84912345678', '+84 912 345 678', '0912.345.678', '091-234-5678', ' 0912 345 678 '])(
    'accepts %s',
    (input) => expect(normalizeVnPhone(input)).toBe('+84912345678'),
  );
  it.each(['0312345678', '0512345678', '0712345678', '0812345678', '0912345678'])('accepts prefix of %s', (input) =>
    expect(normalizeVnPhone(input)).toMatch(/^\+84[35789]\d{8}$/),
  );
  it.each(['', 'abc', '0212345678', '0112345678', '091234567', '09123456789', '+1 415 555 2671', '+8491234567a', '0084912345678', '+840912345678', '912345678'])(
    'rejects %s',
    (input) => expect(normalizeVnPhone(input)).toBeNull(),
  );
});

describe('formatVnPhone', () => {
  it('formats E.164 as national', () => expect(formatVnPhone('+84912345678')).toBe('0912 345 678'));
  it('returns the input unchanged when it is not a +84 mobile number', () => expect(formatVnPhone('+14155552671')).toBe('+14155552671'));
});

describe('isPlaceholderEmail', () => {
  it.each(['84912345678@phone.invalid', '84912345678@PHONE.invalid'])('is true of %s', (email) => expect(isPlaceholderEmail(email)).toBe(true));
  it.each(['lan@example.com', 'phone.invalid@example.com', 'lan@telephone.invalid', 'phone.invalid', ''])('is false of %j', (email) =>
    expect(isPlaceholderEmail(email)).toBe(false),
  );
});

describe('confirmsAccount', () => {
  const both = { email: 'Lan@example.com', phone: '+84912345678' };
  const phoneOnly = { email: null, phone: '+84912345678' };

  it.each(['Lan@example.com', 'lan@EXAMPLE.com', ' lan@example.com '])('takes the email as %j', (typed) => {
    expect(confirmsAccount(typed, both)).toBe(true);
  });
  it.each(['', 'lan', 'lan@example.co', 'lan@example.comm', '0912345678', '+84912345678'])('refuses %j for an account with an email', (typed) => {
    expect(confirmsAccount(typed, both)).toBe(false);
  });
  it.each(['0912345678', ' 0912 345 678 ', '+84 912.345.678'])('takes the phone number as %j when there is no email', (typed) => {
    expect(confirmsAccount(typed, phoneOnly)).toBe(true);
  });
  it.each(['', '0912345679', '091234567', 'null'])('refuses %j for a phone-only account', (typed) => {
    expect(confirmsAccount(typed, phoneOnly)).toBe(false);
  });
  it.each(['', 'null'])('refuses %j for an account with neither', (typed) => {
    expect(confirmsAccount(typed, { email: null, phone: null })).toBe(false);
  });
});

describe('maskEmail', () => {
  it('keeps two letters and the domain', () => expect(maskEmail('nguyen@gmail.com')).toBe('ng•••@gmail.com'));
  it('masks short names', () => {
    expect(maskEmail('a@x.com')).toBe('a•••@x.com');
    expect(maskEmail('ab@x.com')).toBe('a•••@x.com');
  });
  it('returns input without @ unchanged', () => expect(maskEmail('nope')).toBe('nope'));
});
