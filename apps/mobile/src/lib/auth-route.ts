/**
 * Which part of the app a person sees, from whether onboarding is done and where sign-in stands.
 * Pure: the root layout's `Stack.Protected` guards use it.
 */

export type AuthStatus = 'loading' | 'signed-out' | 'needs-name' | 'signed-in';
export type AppRoute = 'onboarding' | 'auth' | 'name' | 'app';

/** `loading` counts as signed out: the splash screen covers it, and nothing signed-in is shown early. */
export function routeFor({ onboarded, status }: { onboarded: boolean; status: AuthStatus }): AppRoute {
  if (!onboarded) return 'onboarding';
  if (status === 'signed-in') return 'app';
  if (status === 'needs-name') return 'name';
  return 'auth';
}

/** Where a guard that blocked a screen should send the person. */
export function homeFor(route: AppRoute): '/onboarding' | '/auth' | '/auth/name' | '/' {
  switch (route) {
    case 'onboarding':
      return '/onboarding';
    case 'name':
      return '/auth/name';
    case 'app':
      return '/';
    default:
      return '/auth';
  }
}

/**
 * Signed in and already off the sign-in and onboarding screens. The moment sign-in completes the
 * guard still has to redirect to Home, which would replace anything opened before it.
 */
export function pastGate(route: AppRoute, pathname: string): boolean {
  return route === 'app' && !/^\/(auth|onboarding)(\/|$)/.test(pathname);
}

/**
 * A phone account is created with its number as the name; until the person gives a real one it
 * "needs a name". Email and Google accounts always have one.
 */
export function needsName(user: { name?: string | null; phoneNumber?: string | null }): boolean {
  const phone = user.phoneNumber?.trim();
  if (!phone) return false;
  const name = (user.name ?? '').trim();
  return name === '' || name === phone;
}

/** Which method an account signs in with, for the account screen. */
export function methodOf(user: { phoneNumber?: string | null; image?: string | null; email?: string | null }, providers?: string[]): 'google' | 'phone' | 'email' {
  if (providers?.includes('google')) return 'google';
  if (providers?.includes('credential')) return 'email';
  if (user.phoneNumber) return 'phone';
  if (user.image && /googleusercontent\.com/.test(user.image)) return 'google';
  return 'email';
}

/**
 * Whether a vanished session should show "your session has ended": it did exist, it is gone, and
 * the person did not ask for it (log out, delete account, change server).
 */
export function endedByServer(o: { hadUser: boolean; hasUser: boolean; deliberate: boolean }): boolean {
  return o.hadUser && !o.hasUser && !o.deliberate;
}

export function methodFromAccounts(accounts: { providerId: string }[] | null | undefined, user: Parameters<typeof methodOf>[0]): 'google' | 'phone' | 'email' {
  return methodOf(user, accounts?.map((a) => a.providerId));
}
