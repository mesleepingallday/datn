import { describe, expect, it } from 'vitest';
import { endedByServer, homeFor, methodFromAccounts, methodOf, needsName, routeFor, pastGate } from '../src/lib/auth-route';

describe('routeFor', () => {
  it('onboarding comes first, whatever the sign-in state', () => {
    for (const status of ['loading', 'signed-out', 'needs-name', 'signed-in'] as const) {
      expect(routeFor({ onboarded: false, status })).toBe('onboarding');
    }
  });
  it('an onboarded person sees auth until signed in', () => {
    expect(routeFor({ onboarded: true, status: 'signed-out' })).toBe('auth');
    expect(routeFor({ onboarded: true, status: 'loading' })).toBe('auth');
    expect(routeFor({ onboarded: true, status: 'needs-name' })).toBe('name');
    expect(routeFor({ onboarded: true, status: 'signed-in' })).toBe('app');
  });
  it('homeFor names the place for each route', () => {
    expect(homeFor('onboarding')).toBe('/onboarding');
    expect(homeFor('auth')).toBe('/auth');
    expect(homeFor('name')).toBe('/auth/name');
    expect(homeFor('app')).toBe('/');
  });
});

describe('needsName', () => {
  it('only a phone account whose name is still its number', () => {
    expect(needsName({ name: '+84912345678', phoneNumber: '+84912345678' })).toBe(true);
    expect(needsName({ name: '', phoneNumber: '+84912345678' })).toBe(true);
    expect(needsName({ name: 'Hải', phoneNumber: '+84912345678' })).toBe(false);
    expect(needsName({ name: 'a@b.c' })).toBe(false);
    expect(needsName({ name: '+84912345678', phoneNumber: null })).toBe(false);
  });
});

describe('methodOf', () => {
  it('prefers the linked providers, then the phone, then the photo', () => {
    expect(methodOf({}, ['google'])).toBe('google');
    expect(methodOf({}, ['credential'])).toBe('email');
    expect(methodOf({ phoneNumber: '+84912345678' })).toBe('phone');
    expect(methodOf({ image: 'https://lh3.googleusercontent.com/a' })).toBe('google');
    expect(methodOf({ email: 'a@b.c' })).toBe('email');
  });
});

describe('endedByServer', () => {
  it('only an unasked-for loss of a session shows the notice', () => {
    expect(endedByServer({ hadUser: true, hasUser: false, deliberate: false })).toBe(true);
    expect(endedByServer({ hadUser: true, hasUser: false, deliberate: true })).toBe(false); // log out, delete, change server
    expect(endedByServer({ hadUser: false, hasUser: false, deliberate: false })).toBe(false);
    expect(endedByServer({ hadUser: true, hasUser: true, deliberate: false })).toBe(false);
  });
});

describe('methodFromAccounts', () => {
  it('uses the linked accounts when known', () => {
    expect(methodFromAccounts([{ providerId: 'google' }], {})).toBe('google');
    expect(methodFromAccounts([{ providerId: 'credential' }], { phoneNumber: '+84912345678' })).toBe('email');
    expect(methodFromAccounts(null, { phoneNumber: '+84912345678' })).toBe('phone');
  });
});

describe('pastGate', () => {
  it('is true once signed in and off the sign-in and onboarding screens', () => {
    expect(pastGate('app', '/')).toBe(true);
    expect(pastGate('app', '/train/SE1')).toBe(true);
  });
  it('is false while the guard is still moving the person into the app', () => {
    expect(pastGate('app', '/auth')).toBe(false);
    expect(pastGate('app', '/auth/verify')).toBe(false);
    expect(pastGate('app', '/onboarding')).toBe(false);
  });
  it('is false when not signed in', () => {
    expect(pastGate('auth', '/')).toBe(false);
    expect(pastGate('onboarding', '/')).toBe(false);
  });
});
