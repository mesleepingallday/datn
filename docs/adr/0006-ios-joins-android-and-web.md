# 6. iOS joins Android and the web

Date: 2026-12-18

## Status

Accepted. Supersedes the MVP spec's "iOS is out of scope".

## Context

The owner wants the app to install on an iPhone and launch well, alongside Android, from the accounts work onwards. The constraints are:

- **No Mac.** All builds go through EAS in the cloud.
- **Signing.** Expo's docs say every build that runs on a real iPhone must be signed by a paid Apple Developer Program account (99 USD a year) when there is no Mac. Install is ad hoc: registered devices only, up to 100 iPhones a year.
- **Plain http.** The demo API is plain http on the LAN.
  - Android allows it through `usesCleartextTraffic`.
  - iOS App Transport Security (ATS) blocks plain http by default.
  - Since iOS 14, an app that connects to a device on the local network needs the Local Network permission and a usage string.
- **Native modules** must support iOS. They do: MapLibre, Reanimated, keyboard-controller, svg, secure-store, and Google Sign-In through its config plugin.

## Decision

1. **Platforms.** `platforms: ['ios', 'android', 'web']`, with these iOS settings:
   - `ios.bundleIdentifier`: `vn.datn.vr`
   - `ios.supportsTablet: true`
   - `ios.config.usesNonExemptEncryption: false`
2. **LAN access.**
   - `ios.infoPlist.NSAppTransportSecurity`: `{ NSAllowsLocalNetworking: true }`.
   - `NSLocalNetworkUsageDescription`: a Vietnamese sentence explaining that the demo connects to the timetable server on the local network.
   - **Fallback:** if a real iPhone still refuses a bare LAN IP, set `NSAllowsArbitraryLoads: true`. Record the change here.
3. **Google Sign-In.** The config plugin is added only when `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME` is set; this is the reversed iOS client ID from Google Cloud. Without it, the Google button is hidden on iOS.
4. **EAS profiles.**
   - `development` (dev client), for working with Metro.
   - `preview` (internal distribution with the JS embedded), for a demo iPhone that has to run without a laptop's Metro.
5. **Checking without a Mac.** Run `npx expo config --type introspect`. It shows the Info.plist keys and URL schemes.

## Considered options

- **Expo Go on iOS.** The app uses modules that Expo Go does not ship: MapLibre, Google Sign-In and keyboard-controller. Rejected.
- **Simulator builds.** They need macOS to run. Rejected.
- **Free Apple ID plus Sideloadly from Windows.** Unofficial and unverified, and apps expire after about 7 days. It stays an emergency fallback, not the plan.
- **`NSAllowsArbitraryLoads` from the start.** It turns ATS off for every host. Rejected unless the narrower exception fails on a device.

## Consequences

- The owner needs a paid Apple Developer account before any iPhone install, and must register each test iPhone with `eas device:create`.
- iOS gets its own Google OAuth client ID and URL scheme.
- Every later native module must support iOS, or be guarded by platform.
- QA doubles. The README smoke checklist gains an iPhone column.
