# 5. Required accounts, self-hosted with Better Auth in the API

Date: 2026-12-18

## Status

Accepted.

This decision overturns the MVP spec's "no full user accounts" and the pain-point analysis's T15 and W3.

## Context

The MVP had no accounts. Each install was anonymous and everything stayed on the device. The owner now wants every passenger to have an account, because the next features need to know who the person is:

- booking a ticket;
- following friends' journeys.

Three sign-in methods are required:

- Google;
- a phone number with an SMS code;
- any email address with a password, plus Forgot password.

The owner's rule is "no more mockups", so every method must use a real provider.

The constraints:

- **Budget:** free tiers only, and no payment card.
- **Repo:** public.
- **Back end:** one Hono process on PGlite.
- **Platforms:** Android, iOS (ADR-0006) and the web.

## Decision

1. **Sign-in is required.** After onboarding, the app shows only the auth screens until the person is signed in.
   - Public timetable reads on the API stay public.
   - `POST /chat` requires a session, to protect the Gemini quota.
2. **Better Auth runs inside our Hono API** at `/auth/*`. It uses its Drizzle adapter on our PGlite, so users and sessions live in our database.
   - Plugins: email + password with email codes (`emailOTP`), `phoneNumber`, Google ID-token sign-in (`clientId` as an array for web, Android and iOS), `expo()`, `haveIBeenPwned()`.
   - Sessions are server-side: 30 days, renewed daily, and revocable.
3. **Phone sign-in has no password and accepts +84 numbers only.** SMS goes through one adapter.
   - The adapter posts to `SMS_ENDPOINT`, which is left blank until the owner picks a provider.
   - In development only, a console sender prints codes.
   - In production with no endpoint, phone sign-in answers 503.
4. **Email goes out through Gmail SMTP** with an app password (nodemailer).
5. **Passwords are hashed with argon2id** (OWASP's settings). The rules are 8 to 128 characters, with no character-class rules, and breached passwords are refused.
6. **Session storage:**
   - The app keeps the session in expo-secure-store (Keychain/Keystore) on native.
   - The web uses an httpOnly cookie.

## Considered options

- **Hand-written auth in Hono.** Full control, but two to three times the code in the riskiest part of the system: hashing, OTP storage, sessions, rate limits and enumeration. Rejected.
- **Firebase Auth.** Phone sign-in needs the Blaze plan and a card, and user data would leave our database. Rejected.
- **Supabase Auth.** Still needs an SMS provider, adds a second backend, and splits the data. Rejected.
- **Clerk.** A hosted service with no way to show the server side in a thesis. Rejected.
- **Optional accounts (sign in only to book or share).** Less friction for a quick timetable lookup. The owner chose required accounts.

## Consequences

**New dependencies**

- API: `better-auth`, `@node-rs/argon2` and `nodemailer`.
- App: `@better-auth/expo`, `expo-secure-store` and `@react-native-google-signin/google-signin`.
- The new native modules need new EAS dev builds.

**Things the owner must set up**

- Google OAuth clients for web, Android and iOS.
- A Gmail app password.
- `BETTER_AUTH_SECRET`.
- Later, an SMS provider.

**Friction for new users**

A first-time user must sign up before looking up a train. This is pain point G04 in our own analysis. One-tap Google sign-in and passwordless phone sign-in keep the cost low.

**Known security gap in the demo**

The LAN demo uses plain http, so credentials cross the local network unencrypted. Anything beyond a demo needs HTTPS. This is documented in the spec, section 9.

**Personal data**

The app now holds personal data (a name and an email or phone number), so it must honour Law 91/2025/QH15. It provides a privacy page and account deletion.
