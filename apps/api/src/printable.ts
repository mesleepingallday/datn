/** `s` on one line, without control and formatting characters, which can steer a terminal or reorder text, or broken ones. */
export const printable = (s: string): string => s.replace(/[\s\p{Cc}\p{Cf}\p{Cs}]+/gu, ' ').trim();
