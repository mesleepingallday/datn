import { describe, expect, it } from 'vitest';
import { cleanEmail, formatCountdown, initials, isEmail, secondsLeft } from '../src/lib/auth-format';

describe('auth-format', () => {
  it('isEmail is loose but not empty', () => {
    expect(isEmail('ten@gmail.com')).toBe(true);
    expect(isEmail(' ten@gmail.com ')).toBe(true);
    expect(isEmail('ten@gmail')).toBe(false);
    expect(isEmail('ten gmail.com')).toBe(false);
    expect(isEmail('')).toBe(false);
  });
  it('cleanEmail trims and lowercases', () => {
    expect(cleanEmail('  Ten@Gmail.COM ')).toBe('ten@gmail.com');
  });
  it('formatCountdown', () => {
    expect(formatCountdown(59)).toBe('0:59');
    expect(formatCountdown(60)).toBe('1:00');
    expect(formatCountdown(5.2)).toBe('0:06');
    expect(formatCountdown(-3)).toBe('0:00');
  });
  it('secondsLeft counts down and stops at 0', () => {
    expect(secondsLeft(0, 0, 60)).toBe(60);
    expect(secondsLeft(0, 1500, 60)).toBe(59);
    expect(secondsLeft(0, 61_000, 60)).toBe(0);
  });
  it('initials', () => {
    expect(initials('Nguyễn Văn Hải')).toBe('NH');
    expect(initials('hải')).toBe('H');
    expect(initials('  ')).toBe('?');
    expect(initials('Đào Lan')).toBe('ĐL');
  });
});
