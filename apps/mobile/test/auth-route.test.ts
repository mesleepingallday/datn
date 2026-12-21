import { describe, expect, it } from 'vitest';
import { homeFor, methodOf, needsName, routeFor } from '../src/lib/auth-route';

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
