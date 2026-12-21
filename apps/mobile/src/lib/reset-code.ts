/**
 * The password-reset code, held in memory between the code screen and the new-password screen.
 * Kept out of route params so it never appears in a URL or in navigation state.
 */
let held: { email: string; code: string } | null = null;

export function holdResetCode(email: string, code: string): void {
  held = { email, code };
}

export function readResetCode(email: string): string | null {
  return held && held.email === email ? held.code : null;
}

export function clearResetCode(): void {
  held = null;
}
