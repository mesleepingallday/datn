# Accounts: sign up, log in, log out, forgot password (Google, phone, email)

Date: 2026-12-18
Status: building. The owner said "go ahead", asked for best-practice security choices ("just choose and do the best"), and set an unattended goal. Items marked *(call)* are my decisions on their behalf, so they are easy to find and overturn.
Related: ADR-0005 (accounts with Better Auth), ADR-0006 (iOS joins Android and web), `docs/research/pain-points.md` (T15, W3, G04).

## 1. Intent

Every passenger has their own account. The owner's reason is the features that come next: **booking a ticket** and **following friends' journeys**. Both need to know who the person is.

This round builds only the account itself:

- sign up
- log in
- log out
- forgot password

There are three ways in:

- **Google**
- **a Vietnamese phone number plus an SMS code**
- **any email address** (Gmail or another provider) with a password

The owner's rule is "no more mockups". Every method talks to a real provider, and nothing is simulated in a release build.

The app must also **install and launch well on iPhone**, not only on Android, and keep working on the web.

## 2. Goals

- **G1** Sign up or log in with Google. Android and iOS use the native account sheet; the web uses a redirect.
- **G2** Sign up or log in with a phone number (+84) and a 6-digit SMS code. No password.
- **G3** Sign up with name, email and password; confirm the email with a 6-digit code; log in with email and password.
- **G4** Forgot password for email accounts: a code by email, then a new password, then the person is signed in.
- **G5** Log out, which revokes the session on the server. Delete the account.
- **G6** Sign-in is required. After onboarding, no other screen opens until the person has an account.
- **G7** Sessions survive app restarts: Keychain/Keystore on native (expo-secure-store), an httpOnly cookie on the web. An expired or revoked session sends the person back to sign-in.
- **G8** iOS: the app builds with EAS for iPhone (bundle `vn.datn.vr`) and reaches the API.
- **G9** A security baseline from OWASP ASVS 5.0 (V6 Authentication, V7 Session management) and MASVS v2 (STORAGE, AUTH, NETWORK, PRIVACY). See section 9.

## 3. Non-goals (this round)

Out of scope this round:

- booking
- friends
- editing the profile beyond the first-time name
- changing the password while signed in (Forgot password covers it)
- adding a second sign-in method to an existing account
- Sign in with Apple and two-factor sign-in
- App Store or Play Store release
- syncing recents or followed runs to the account
- admin tools (added later, see ADR-0010)

## 4. Anti-goals

- **No fake sign-in path in a release build.** The console code sender for SMS and email exists only when `NODE_ENV=development`. It prints `DEV ONLY` beside every code.
- **Session tokens never go anywhere else.** Not in AsyncStorage, logs, URLs or analytics.
- **No telling strangers whether an account exists.** Forgot password and sign-up must not reveal whether an email or phone number has an account (section 9).
- **No secrets in the repo.** The repo is public. All secrets live in `apps/api/.env` (git-ignored). Google client IDs are public identifiers and may live in `EXPO_PUBLIC_*` variables.
- **No copy that presents booking or friends as available today.** Copy may say "sắp tới" (coming soon).

## 5. Constraints

- **Stack:**
  - Hono 4 API and PGlite (file-backed, one process), with Drizzle.
  - Expo SDK 58, RN 0.88 and expo-router.
  - The redesign's design system (`2026-12-11-redesign-design.md`).
  - Every string in both vi and en.
- **Budget:** free tiers, no payment card.
  - Email goes through Gmail SMTP with an app password (about 500 messages a day).
  - The SMS provider is undecided. The owner left its endpoint blank and will add it later.
- **iPhone install needs a paid Apple Developer Program membership** (99 USD a year).
  - Expo's docs say every build that runs on a real iPhone has to be signed by a paid account when there is no Mac.
  - An unofficial fallback is re-signing with a free Apple ID through Sideloadly. The app then expires after about 7 days. This is not verified.
- **The demo API is plain http on the LAN.** Android allows it through `usesCleartextTraffic`. iOS needs an App Transport Security (ATS) exception and the Local Network permission (ADR-0006).
- **New native modules need new dev builds.** expo-secure-store and @react-native-google-signin/google-signin mean new EAS dev builds on both platforms.

## 6. Approaches

- **A. Better Auth inside our Hono API (chosen).**
  - It is an open-source TypeScript library that we host ourselves, through its Drizzle adapter on our PGlite.
  - Its plugins match our methods exactly:
    - `emailAndPassword` plus `emailOTP`, for the verification and reset codes;
    - `phoneNumber`, whose own `sendOTP` hook calls our blank-endpoint SMS adapter;
    - Google sign-in with an ID token from the native SDKs, with `clientId` as an array covering web, Android and iOS.
  - The Expo client plugin keeps the session in expo-secure-store.
  - It also has a built-in rate limiter, a `haveIBeenPwned` plugin and `deleteUser`.
  - Trade-off: a dependency to learn and keep current, and its tables live in our database.
- **B. Hand-written auth in Hono.**
  - Full control, and a good thesis chapter.
  - But it means two to three times the code in the most security-critical part, all of it ours to get wrong: hashing, OTP storage, sessions, rate limits and enumeration protection.
- **C. Hosted auth (Firebase Auth, Supabase or Clerk).**
  - Quick UI SDKs.
  - But phone sign-in is not free: Firebase needs the Blaze plan and a card, and Supabase needs an SMS provider anyway.
  - User data would be split from our database, and the thesis could not show the server side.

The owner handed me the choice. A gives the most security for the least code and keeps the data in our database.

## 7. Product design

### 7.1 Where sign-in sits

The root guard has three states:

| State | Shows |
|---|---|
| not onboarded | onboarding (unchanged) |
| onboarded, signed out (or signed in but no name yet) | the `auth` stack |
| onboarded and signed in | the app |

- **First run:** Language, Meet Bol, Bắt đầu, then the gate reveal (unchanged). The reveal now uncovers the **welcome screen** instead of Home. After sign-in, Home fades in.
- **A signed-out returning person** opens on the welcome screen with no onboarding.
- **Replay intro** (Settings) while signed in runs onboarding, then the gate, then Home.
- **Back on the welcome screen** never re-enters onboarding; Android Back leaves the app.
- **The chat bubble** is hidden on every `/auth` route.
- **`settings/server`** is reachable when signed in and when signed out. A signed-out person with a wrong server address must be able to fix it.

### 7.2 Methods

- **Google:** one tap; signing up and logging in are the same action.
  - Accounts are linked: if someone has an email account and later uses Google with the same verified address, Google joins that account. Google is a trusted provider.
- **Phone:** **+84 numbers only** *(call)*.
  - This stops SMS-pumping fraud on international numbers. Foreign visitors use Google or email (pain point G04).
  - No password: every log-in is a new SMS code. The first time, the app asks for a name.
- **Email:** separate **Log in** and **Create account** screens.
  - A single "type your email first" screen would reveal whether an account exists.
  - Password rules: at least 8 and at most 128 characters, with no character-class rules (ASVS 5.0 V6.2).
  - Passwords found in known breaches are refused (HIBP k-anonymity range API).

### 7.3 Screens

The screens use the redesign's look:

- canvas background and surface groups;
- `Input` (label above, 48 dp) and `Button` (`lg` 52 dp for the main action);
- `ScreenHeader variant="back"` on every screen except the welcome screen.

Every screen scrolls inside a keyboard-aware scroll view, so the main button stays above the keyboard. Copy is given as vi, then en.

**Welcome `/auth`**

```
┌──────────────────────────────┐
│        [ small arch scene ]   │  ArchShape with the day/night scene, about 96 dp wide, no Bol
│                              │
│  Đăng nhập để tiếp tục        │  largeTitle
│  Mỗi người dùng cần một tài   │  body, ink-2
│  khoản riêng. Sắp tới, tài    │
│  khoản dùng để đặt vé và theo │
│  dõi hành trình cùng bạn bè.  │
│                              │
│ [G  Tiếp tục với Google     ] │  Google brand button: official G mark, surface + hairline
│ [📱 Tiếp tục với số điện thoại]│  secondary, Phone icon (lucide)
│ [✉  Tiếp tục với email      ] │  secondary, Mail icon
│                              │
│  Khi tiếp tục, bạn đồng ý với │  footnote, ink-2, with a "Quyền riêng tư" link
│  cách ứng dụng xử lý dữ liệu  │
│  cá nhân. Quyền riêng tư      │
│                 Đổi máy chủ   │  ghost text button, bottom
└──────────────────────────────┘
```

- en copy:
  - Title: "Sign in to continue".
  - Body: "Everyone needs their own account. Soon you'll use it to book tickets and follow journeys with friends."
  - Buttons: "Continue with Google" / "Continue with phone number" / "Continue with email".
  - Footnote: "By continuing you agree to how the app handles your personal data. Privacy".
  - Footer link: "Change server".
- The Google button is hidden when Google is not configured (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` unset). The app then logs a dev warning.
- A banner (surface-2, an Info icon) shows when the last session ended on the server:
  - "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại." / "Your session has ended. Please log in again."

**Email log in `/auth/email`**: header "Đăng nhập bằng email" / "Log in with email".

- Fields:
  - Email: email keyboard; `autoComplete="email"`; `textContentType="username"` so iOS can fill saved passwords.
  - Mật khẩu / Password: secure entry; eye toggle "Hiện mật khẩu" / "Show password"; `autoComplete="current-password"`; `textContentType="password"`.
- Under the password, the link "Quên mật khẩu?" / "Forgot password?". It passes the typed email on.
- Main button: "Đăng nhập" / "Log in".
- Footer: "Chưa có tài khoản? Tạo tài khoản" / "No account yet? Create account".
- Wrong email or password:
  - "Email hoặc mật khẩu không đúng. Kiểm tra lại hoặc chọn Quên mật khẩu." / "Email or password is wrong. Check them, or choose Forgot password."
  - One generic message for both cases.
- Email not verified yet: the server sends a new code and the app goes to Code.
  - Notice: "Email này chưa được xác minh. Mã mới vừa được gửi." / "This email isn't verified yet. We've sent a new code."

**Create account `/auth/register`**: header "Tạo tài khoản" / "Create account".

- Fields:
  - Họ và tên / Full name: `autoComplete="name"`.
  - Email.
  - Mật khẩu / Password: `autoComplete="new-password"`, `textContentType="newPassword"`; helper "Ít nhất 8 ký tự." / "At least 8 characters."
- Main button: "Tạo tài khoản" / "Create account". Below it, the privacy footnote.
- Footer: "Đã có tài khoản? Đăng nhập" / "Already have an account? Log in".
- Field errors:
  - Empty name: "Hãy nhập tên của bạn." / "Enter your name."
  - Bad email: "Email chưa đúng định dạng, ví dụ ten@gmail.com." / "That email doesn't look right, e.g. name@gmail.com."
  - Short password: "Mật khẩu cần ít nhất 8 ký tự." / "Use at least 8 characters."
  - Breached password: "Mật khẩu này đã bị lộ trong các vụ rò rỉ dữ liệu. Hãy chọn mật khẩu khác." / "This password has appeared in a data breach. Choose another one."
- On success the app goes to Code (purpose: verify email).
- If the email already has an account, the app looks exactly the same. That person receives an email saying they already have an account and how to log in or reset (section 9).

**Phone `/auth/phone`**: header "Số điện thoại" / "Phone number".

- Title: "Số điện thoại của bạn" / "Your phone number".
- One field with a fixed `+84` prefix inside it.
  - Placeholder: "912 345 678".
  - It accepts `0912345678`, `912345678` and `+84912345678`, with spaces or dots.
  - `keyboardType="phone-pad"`, `autoComplete="tel"`.
- Helper: "Chúng tôi sẽ gửi mã gồm 6 chữ số qua SMS." / "We'll text you a 6-digit code."
- Main button: "Gửi mã" / "Send code".
- Errors:
  - Invalid number: "Số điện thoại chưa đúng. Nhập số di động Việt Nam gồm 10 chữ số, ví dụ 0912 345 678." / "That number isn't valid. Enter a 10-digit Vietnamese mobile number, e.g. 0912 345 678."
  - SMS unavailable (503): "Chưa gửi được SMS lúc này. Hãy dùng Google hoặc email để tiếp tục." / "We can't send texts right now. Use Google or email to continue."
  - Asked too soon (429): "Bạn vừa yêu cầu mã. Hãy đợi {{seconds}} giây rồi thử lại." / "You just asked for a code. Wait {{seconds}} seconds and try again."
  - Daily cap reached: "Số này đã nhận quá nhiều mã hôm nay. Hãy thử lại sau hoặc dùng cách khác." / "This number has had too many codes today. Try later or use another way."

**Code `/auth/verify`**: one screen serves three purposes.

| Purpose | Where it goes next |
|---|---|
| `email-verification` | signed in |
| `phone` | signed in; a new person goes to Name |
| `reset` | New password |

Header: "Nhập mã xác minh" / "Enter the code".

```
  Mã gồm 6 chữ số đã gửi tới
  ng•••@gmail.com.  Đổi email
  ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐        six cells, one hidden TextInput
  │ 1││ 2││ 3││  ││  ││  │        48×56, tabular digits, go outline on the active cell
  └──┘└──┘└──┘└──┘└──┘└──┘
  [        Xác nhận        ]       primary; also auto-submits at 6 digits
  Gửi lại mã sau 0:59              ghost, disabled while counting down, then "Gửi lại mã"
  Không thấy email? Xem thư mục    email only, footnote
  Spam hoặc Quảng cáo.
```

- Body text:
  - Email or phone: "Mã gồm 6 chữ số đã gửi tới {{to}}." / "We sent a 6-digit code to {{to}}." `to` is a masked email (`ng•••@gmail.com`) or a spaced phone number (`0912 345 678`).
  - Reset (it must not reveal whether the account exists): "Nếu {{to}} có tài khoản, mã gồm 6 chữ số đã được gửi tới đó." / "If {{to}} has an account, we've sent a 6-digit code there."
- Links and buttons:
  - "Đổi email" / "Change email", or "Đổi số" / "Change number": goes back.
  - "Gửi lại mã sau {{time}}" / "Resend code in {{time}}" while counting down, then "Gửi lại mã" / "Resend code".
- The input:
  - Accepts pasting.
  - Autofill: `textContentType="oneTimeCode"` on iOS, `autoComplete="sms-otp"` on Android, `autoComplete="one-time-code"` on the web.
  - Label: "Mã xác minh, 6 chữ số" / "Verification code, 6 digits".
- Errors (announced to screen readers):
  - Wrong code: "Mã chưa đúng. Kiểm tra tin nhắn mới nhất rồi nhập lại." / "That code isn't right. Check the latest message and try again."
  - Expired: "Mã đã hết hạn. Chọn Gửi lại mã." / "That code has expired. Choose Resend code."
  - Too many tries: "Bạn đã nhập sai quá nhiều lần. Chọn Gửi lại mã để nhận mã mới." / "Too many wrong tries. Choose Resend code to get a new one."

**Name `/auth/name`**: only for a phone account whose name is still its number.

- Title: "Bạn tên là gì?" / "What's your name?".
- Body: "Tên hiển thị trong tài khoản của bạn." / "Shown on your account."
- Field: Họ và tên / Full name.
- Main button: "Tiếp tục" / "Continue".
- There is no Back: the account already exists. If the app is closed here, it opens on this screen again.

**Forgot password `/auth/forgot`**: header "Quên mật khẩu" / "Forgot password".

- Body: "Nhập email bạn dùng để đăng nhập. Chúng tôi sẽ gửi mã để đặt lại mật khẩu." / "Enter the email you log in with. We'll send a code to reset your password."
- Email field, filled in from the log-in screen.
- Main button: "Gửi mã" / "Send code". It goes to Code with purpose `reset`.

**New password `/auth/new-password`**: header "Mật khẩu mới" / "New password".

- Field: "Mật khẩu mới" / "New password", with the eye toggle and the 8-character helper.
- Main button: "Lưu và đăng nhập" / "Save and log in".
- On success, every other session is revoked, and the app signs in with the new password and opens Home.
- If the code was already used or has expired: "Mã đã hết hạn. Hãy yêu cầu mã mới." / "That code has expired. Ask for a new one." The app then goes back to Forgot password.

**Settings: a new first group "Tài khoản" / "Account"**

- One `ListRow`:
  - Leading avatar: the Google photo, or initials on go-soft.
  - Title: the name.
  - Under it: the email, or the phone as `0912 345 678`. A phone account's placeholder email is never shown.
  - A chevron; the row opens `/settings/account`.
- Settings, About also gets a "Quyền riêng tư" / "Privacy" row.

**Account `/settings/account`**: header "Tài khoản" / "Account".

- Group 1 (read-only rows):
  - Tên / Name.
  - Email or Số điện thoại / Phone.
  - "Đăng nhập bằng" / "Signed in with": Google, Email or Số điện thoại / Phone.
- Group 2: "Đăng xuất" / "Log out". No confirmation: it is reversible.
- Group 3: "Xóa tài khoản" / "Delete account" in danger colour. It opens a sheet:
  - Title: "Xóa tài khoản?" / "Delete your account?".
  - Body: "Tài khoản, tên và thông tin đăng nhập của bạn sẽ bị xóa vĩnh viễn khỏi máy chủ. Lịch sử tra cứu trên máy này vẫn được giữ." / "Your account, name and sign-in details will be permanently deleted from the server. Search history on this phone stays."
  - Buttons: destructive "Xóa vĩnh viễn" / "Delete forever", and ghost "Giữ tài khoản" / "Keep account".
- If the session is older than 24 hours, the server refuses the delete (fresh-session rule). The sheet then says:
  - "Vì an toàn, hãy đăng nhập lại rồi xóa tài khoản." / "For safety, log in again, then delete your account."
  - With the button "Đăng nhập lại" / "Log in again", which logs out.

**Privacy `/auth/privacy`** (also reached from Settings, About): plain text, vi and en. It covers:

- **What is stored:**
  - the name;
  - the email or phone number;
  - for email accounts, a password hash (never the password);
  - the Google photo link, if Google is used;
  - session records with IP address and device type, for security.
- **Why:** to sign in, and soon for booking and friends.
- **Where:** the app's server.
- **How long:** until the account is deleted; sessions last 30 days.
- **Rights** under Law 91/2025/QH15 on personal data protection (in force 1/1/2026): know, agree or refuse, see, correct, delete, withdraw consent.
- **How to delete:** Settings, Account, Delete account.

**Server change** (`settings/server`): a note under the field: "Đổi máy chủ sẽ đăng xuất bạn." / "Changing the server logs you out." A session belongs to one server.

### 7.4 Behaviour details

- **While a request runs:** the main button shows its spinner, and the form is disabled. Double taps send nothing twice.
- **Offline or server unreachable:**
  - "Không kết nối được máy chủ. Kiểm tra mạng hoặc chọn Đổi máy chủ." / "Can't reach the server. Check your connection, or choose Change server."
  - A signed-in person with a stored session still opens straight into Home while offline. The session is checked again when the network returns. Only a clear 401 from the server logs them out.
- **Log out and delete:**
  - Both clear the in-memory chat (privacy on a shared phone).
  - Recents and followed runs stay on the device; making them per-account is a non-goal.
- **Language:** the app sends `x-lang: vi|en` with auth requests. Emails and SMS use that language, defaulting to vi.
- **Accessibility:**
  - Every field has a visible label.
  - Errors are announced.
  - Focus starts on the first field.
  - Touch targets are at least 48 dp.
  - Text scales up to font scale 1.3 without clipping; the code cells grow with the text.
  - Dark mode comes from the tokens.

## 8. Technical design

### 8.1 Server (`apps/api`)

New folder `src/auth/`:

- **`auth.ts`**: `createAuth(db, deps)` builds the Better Auth instance. `deps` holds `{ mailer, sms, env }`.
- **`mailer.ts`**: the `Mailer` interface, `send({ to, subject, text, html })`, with three implementations:
  - `gmailMailer(user, appPassword)`: nodemailer to `smtp.gmail.com:465` over TLS;
  - `devConsoleMailer()`: development only;
  - `unavailableMailer()`: throws `EMAIL_UNAVAILABLE`, which answers 503.
  - Mail is never sent to `@phone.invalid` addresses.
- **`sms.ts`**: the `SmsSender` interface, `send(toE164, text)`, with three implementations:
  - `httpSmsSender({ endpoint, token })`: POSTs JSON `{ to, text }` with `Authorization: Bearer <token>`. `SMS_ENDPOINT` is left **blank** for the owner to fill in later; they adapt this function's body to the provider they pick.
  - `devConsoleSms()`: development only.
  - `unavailableSms()`: throws `SMS_UNAVAILABLE`, which answers 503.
  - Selection: a set endpoint gives the HTTP sender; otherwise development gives the console and production gives unavailable.
- **`messages.ts`**: email and SMS text in vi and en for:
  - the verification code;
  - the reset code;
  - the "you already have an account" notice;
  - the phone code. SMS: "Ma xac minh Tra cuu Duong sat: 123456. Het han sau 5 phut." (ASCII, so one SMS segment), plus an en variant.
- **`password.ts`**: argon2id through `@node-rs/argon2` with OWASP's minimum settings: m = 19,456 KiB, t = 2, p = 1 *(call; Better Auth's default is scrypt)*.
- **`session.ts`**: Hono middleware `requireSession(auth)`. It sets `c.var.user`. Without a session it answers 401 `{ error: { code: 'UNAUTHENTICATED', message } }`.

`createApp` mounts `app.on(['GET','POST'], '/auth/*', c => auth.handler(c.req.raw))`, and Better Auth's `basePath` is `/auth`. `AppOptions` gains `auth?: Auth | null`; `server.ts` always passes one.

**CORS:**

- Credentialed requests are allowed only from `WEB_ORIGINS`. The default is `http://localhost:8081` and `http://127.0.0.1:8081`.
- The `origin` function echoes an allowlisted origin and returns `*` for every other origin, so public reads work from anywhere.
- Native apps are not subject to CORS.

**Protected routes:** `POST /chat` requires a session; it guards the Gemini quota. Public reads stay public: stations, trains, search, network, clock and live. *(call: they are VNR's public timetable; the account requirement is enforced in the app.)*

**Better Auth configuration:**

- `appName`: "Tra cứu Đường sắt".
- `baseURL`: `BETTER_AUTH_URL`, default `http://localhost:<PORT>`.
- `basePath`: `/auth`.
- `secret`: `BETTER_AUTH_SECRET`, required. Without it the server keeps running but auth answers 503 `AUTH_NOT_CONFIGURED`, and the startup log says how to set it.
- `database`: `drizzleAdapter(db, { provider: 'pg', schema })`.
- `trustedOrigins`:
  - always: `vr://` and `WEB_ORIGINS`;
  - in development also: `exp://**` and `exp+nguyen-hai://**` (the dev client).
- `emailAndPassword`:
  - `requireEmailVerification: true`;
  - minimum 8, maximum 128 characters;
  - `revokeSessionsOnPasswordReset: true`;
  - `password: { hash, verify }` with argon2id;
  - `onExistingUserSignUp` sends the "you already have an account" email.
- `emailVerification`: `autoSignInAfterVerification: true`, `sendOnSignIn: true`.
- `emailOTP`:
  - `overrideDefaultEmailVerification: true`, `sendVerificationOnSignUp: true`;
  - 6 digits, expires in 600 s, 5 attempts.
- `phoneNumber`:
  - 6 digits, expires in 300 s, 5 attempts;
  - `phoneNumberValidator`: Vietnamese mobile numbers only;
  - `signUpOnVerification`: `getTempEmail` returns `<digits>@phone.invalid` (RFC 2606 reserves `.invalid`, so it can never receive mail); `getTempName` returns the E.164 number.
  - `sendOTP` checks the per-number caps first, then calls `sms.send`.
- `socialProviders.google`, only when `GOOGLE_WEB_CLIENT_ID` is set:
  - `clientId: [WEB, ANDROID, IOS]`, with blanks removed;
  - `clientSecret: GOOGLE_CLIENT_SECRET`.
- `account.accountLinking`: `{ enabled: true, trustedProviders: ['google'] }`.
- `session`:
  - `expiresIn` 30 days, `updateAge` 1 day;
  - the default `freshAge` of 1 day protects delete.
- `user.deleteUser.enabled: true`.
- `rateLimit`:
  - `enabled` everywhere except tests; `storage: 'database'`;
  - default 100 requests per 60 s;
  - stricter per-IP rules (requests per 60 s): `/sign-in/email` 5, `/sign-up/email` 3, `/email-otp/*` send endpoints 3, `/phone-number/send-otp` 3, `/forget-password*` and `/email-otp/request-password-reset` 3, and every verify endpoint 10.
- Per destination, stored in table `auth_code_log` (`channel`, `destination`, `sentAt`):
  - at least 60 s between codes;
  - at most 5 codes in 24 hours per phone and 10 per email.
  - Both caps are checked before sending.
- `plugins`: `[expo(), emailOTP(...), phoneNumber(...), haveIBeenPwned()]`. The HIBP plugin is left out when `NODE_ENV=test`.
- `advanced.cookiePrefix`: `'vr'`.

Exact option and endpoint names must be checked against Better Auth's docs (context7 `/better-auth/better-auth`) at install time. Where they differ from the names above, the behaviour described here wins.

### 8.2 Database (`packages/db`)

- Add Better Auth's tables to the Drizzle schema: `user`, `session`, `account`, `verification` and `rateLimit`, plus the phone-number plugin's fields on `user`.
  - Generate them with `@better-auth/cli generate` against our config, check the output, and commit it.
- Add `auth_code_log`.
- Add one new drizzle-kit migration.

### 8.3 Shared helpers (`packages/core`) *(call: shared and tested once)*

- `normalizeVnPhone(input): string | null` returns E.164 `+84XXXXXXXXX`.
  - Accepts a leading `0`, a leading `84` or `+84`, spaces, dots and dashes.
  - The first digit after the country code must be 3, 5, 7, 8 or 9, followed by exactly 8 more digits.
- `formatVnPhone(e164)` returns `0912 345 678`.
- `maskEmail(email)` returns `ng•••@gmail.com`.

### 8.4 App (`apps/mobile`)

**New packages** (Expo modules through `npx expo install` so the versions match SDK 58):

- `better-auth` (client)
- `@better-auth/expo`, plus its peers
- `expo-secure-store`
- `@react-native-google-signin/google-signin`, the free "Original" API, MIT licence

**Files:**

- **`src/lib/auth-client.ts`**: `createAppAuthClient(apiUrl, lang)`.
  - Native plugins: `expoClient({ scheme: 'vr', storagePrefix: 'vr', storage: SecureStore })`, `emailOTPClient()` and `phoneNumberClient()`.
  - The web uses the same plugins without `expoClient`, and sends cookies (`credentials: 'include'`).
  - Every request carries `x-lang`.
- **`src/state/auth.tsx`**: `AuthProvider`, inside `SettingsProvider`, with one client per `apiUrl`. It exposes:
  - `status`: `'loading' | 'signed-out' | 'needs-name' | 'signed-in'`;
  - `user`, `client`;
  - `signOut(reason?: 'expired')` and `notice`.
  - The splash screen stays up while `status` is `loading`. The first read uses the session cached in SecureStore, so a signed-in person sees Home even offline.
  - Changing `apiUrl` signs out locally.
- **`src/lib/auth-errors.ts`**: a pure function from Better Auth error code (and HTTP status) to an i18n key.
- **`src/lib/auth-route.ts`**: a pure function `routeFor({ onboarded, status })` that returns `'onboarding' | 'auth' | 'name' | 'app'`. The root layout's `Stack.Protected` guards use it.
- **`app/auth/_layout.tsx`** plus the screens in 7.3: `index`, `email`, `register`, `phone`, `verify`, `name`, `forgot`, `new-password` and `privacy`.
- **`app/settings/account.tsx`**.
- **`src/components/ui/code-input.tsx`**: the six-cell code field.
- **`src/components/auth/GoogleButton.tsx`**: the brand button.
- **Google** lives in platform files `src/lib/google.native.ts` and `src/lib/google.web.ts`, so the native module never loads on the web.
  - Native: `GoogleSignin.configure({ webClientId, iosClientId })`, then `signIn()` gives the idToken, then `client.signIn.social({ provider: 'google', idToken: { token } })`. Cancelling shows no message.
  - Web: `client.signIn.social({ provider: 'google', callbackURL: window.location.origin })`.

**Changes to existing code:**

- `createApi` gains an optional auth hook.
  - Requests to `/chat` send the session: the Cookie header from `client.getCookie()` on native, `credentials: 'include'` on the web.
  - A 401 calls `signOut('expired')`.
- `fabVisibleFor` returns false for `/auth` and every path under it.
- i18n gets a new `auth` namespace (vi and en) plus settings keys. The i18n tests must pass.

### 8.5 iOS (ADR-0006)

- `app.config.ts`:
  - `platforms: ['ios', 'android', 'web']`.
  - `ios.bundleIdentifier: 'vn.datn.vr'`, `ios.supportsTablet: true` (the layouts already adapt).
  - `ios.config.usesNonExemptEncryption: false`.
  - `ios.infoPlist`:
    - `NSAppTransportSecurity: { NSAllowsLocalNetworking: true }`;
    - `NSLocalNetworkUsageDescription`: "Ứng dụng kết nối tới máy chủ dữ liệu tàu trong mạng nội bộ khi chạy bản demo." Info.plist text is single-language here *(call)*.
  - Add `['@react-native-google-signin/google-signin', { iosUrlScheme }]` only when `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME` is set. Without it, Google is hidden on iOS.
- `eas.json`:
  - keep `development`;
  - add a `preview` profile: internal distribution, APK on Android, ad hoc on iOS, embedded JS. It runs without Metro, which suits a demo iPhone.
- **Check on Windows:** `npx expo config --type introspect` should show the Info.plist keys and URL schemes.
- **Fallback** if a real iPhone still blocks the LAN IP: `NSAllowsArbitraryLoads: true`, documented in ADR-0006.

### 8.6 Configuration

`apps/api/.env.example` gains these keys, blank and commented:

- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `WEB_ORIGINS`
- `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ANDROID_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID`
- `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAIL_FROM_NAME`
- `SMS_ENDPOINT`, `SMS_TOKEN`

`apps/mobile/.env.example` gains:

- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
- `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`
- `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME`

## 9. Security

| Control | Where |
|---|---|
| Passwords hashed with argon2id (OWASP settings); never logged | `password.ts` |
| Minimum 8, maximum 128 characters; no character-class rules; breached passwords refused (HIBP k-anonymity) | ASVS 5.0 V6.2 |
| Codes: 6 digits; 5 min (SMS) or 10 min (email); at most 5 tries; single use | Better Auth plugins |
| Rate limits per IP and per destination; +84 only for SMS (SMS-pumping fraud) | 8.1 |
| No account enumeration: forgot password always answers the same; sign-up with a taken email answers the same, and the owner gets a notice email; log-in has one generic error | ASVS V6.3 |
| Server-side sessions: 30 days, renewed daily; revoked on log-out and on password reset; deleting needs a session under 1 day old | ASVS V7, MASVS-AUTH |
| Session token in Keychain/Keystore (expo-secure-store); httpOnly cookie on the web; never in AsyncStorage or logs | MASVS-STORAGE-1 |
| Only the data sign-in needs; privacy page; delete account | MASVS-PRIVACY, Law 91/2025/QH15 |
| Secrets only in git-ignored `.env`; `.env.example` has blanks | Public repo |
| Known limitation: the LAN demo uses http, so passwords cross the Wi-Fi unencrypted. Beyond the demo, serve the API over HTTPS (for example a tunnel); the app accepts any server URL in Settings. | MASVS-NETWORK-1 (documented gap) |

## 10. Testing

**API** (vitest, PGlite in memory, a fake mailer and fake SMS sender that capture codes):

- email sign-up, then code, then session;
- log-in before verification sends a new code;
- wrong password gives the generic error;
- forgot password, then code, then new password: the old password fails, the new one works, and old sessions are revoked;
- sign-up with a taken email answers the same and sends the notice;
- phone: send, then verify, creates a new user whose name is the number; updating the name works;
- the 60-second and daily caps;
- a non-Vietnamese number is refused;
- no SMS provider gives 503;
- Google through a stubbed ID-token verifier: a new user is created, and an existing email account is linked;
- `/chat` gives 401 without a session and works with one;
- delete user.

**App** (vitest, pure functions):

- `normalizeVnPhone`, `formatVnPhone`, `maskEmail` (in core);
- the error mapping;
- `routeFor`;
- `fabVisibleFor` on `/auth`;
- i18n parity and usage.

**Manual** (the owner, Sprint 5):

- Android dev build on the S21;
- an iPhone build;
- the web;
- the README smoke checklist.

## 11. Documents to change

- **ADR-0005** (accounts) and **ADR-0006** (iOS).
- **GLOSSARY:** Account, Sign-in method, Verification code, Session.
- **MVP spec:** the accounts and iOS lines now point to the ADRs.
- **README:** environment variables and setup: Google Cloud clients, the Gmail app password, the Apple account, `eas device:create`, iOS builds.
- **`docs/research/pain-points.md`:**
  - T15 becomes "everything except the account stays on the device".
  - W3 splits: accounts are now built (ADR-0005); cloud sync is still won't.
  - G04 gets a note.

## 12. Steps only the owner can do

1. **Google Cloud:**
   - Set up the OAuth consent screen: External, basic scopes. Either publish it or add test users.
   - Create the clients:
     - Web, with its secret and the redirect URI `<BETTER_AUTH_URL>/auth/callback/google`;
     - Android, with package `vn.datn.vr` and the SHA-1 from `eas credentials`;
     - iOS, with bundle `vn.datn.vr`.
   - Put the IDs in the env files.
2. **Gmail:** turn on 2-Step Verification, create an app password, and put it in `apps/api/.env`.
3. **SMS:** choose a provider, then fill in `SMS_ENDPOINT` and `SMS_TOKEN` and adapt `httpSmsSender`.
4. **Apple:** join the Apple Developer Program, then `eas device:create` to register the iPhone, then `eas build -p ios --profile development` (or `preview`).
5. **Android:** make a new dev build (native modules were added).
6. **Secret:** generate `BETTER_AUTH_SECRET` and put it in `apps/api/.env`.

## 13. Left to the builder

- Better Auth's exact API names and error codes;
- the generated table shapes;
- component structure;
- test layout.

These are fine to settle while building, as long as the behaviour above holds.
