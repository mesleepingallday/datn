# Demo script: accounts (about 10 minutes) / Kịch bản demo tài khoản

For the committee. Plain steps, with what to say and what should appear.

## Before you start / Chuẩn bị (do this 15 minutes earlier)

- API running (`pnpm dev`); the startup log must not say accounts are disabled. `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set.
- Phone and laptop on the same network, or USB with `adb reverse tcp:3000 tcp:3000` and `adb reverse tcp:8081 tcp:8081` (re-run after replugging the cable).
- An email inbox you can open on the laptop. Use an address that has never signed up, or delete the old account first (Account -> Delete account).
- Phone sign-in must stay hidden: do not set `EXPO_PUBLIC_PHONE_SIGNIN`.
- Have the app signed out and past the introduction.

## 1. Sign up with email and code / Đăng ký bằng email (2 min)

1. Open the app. Say: "Sign-in is required; the timetable itself is public on the API."
2. Tap "Create account". Enter name, email, a password of 8+ characters. Say: "Passwords are hashed with argon2id, and known breached passwords are refused." (Optional: try `password123`, show it is refused.)
3. Submit. Say: "A 6-digit code is on its way by Gmail."
4. Open the inbox, type the code. Expected: signed in, the Account screen shows the name and email.

## 2. Chat needs sign-in / Trợ lý cần đăng nhập (1 min)

1. Open "Hỏi Bol" and ask "Tàu SE1 khởi hành mấy giờ?". Expected: an answer.
2. Say: "`POST /chat` returns 401 without a session. This protects our free Gemini quota." (Optional: run `curl -X POST http://localhost:3000/chat -H "content-type: application/json" -d "{}"` and show `401 UNAUTHENTICATED`.)

## 3. Restart keeps the session / Khởi động lại vẫn đăng nhập (1 min)

1. Close the app completely and reopen it. Expected: straight to the home screen, no sign-in.
2. Say: "The session is in the phone's secure storage (Keystore/Keychain), valid 30 days, one per server address."

## 4. Sign out and in / Đăng xuất, đăng nhập lại (1 min)

1. Account -> Sign out. Expected: back to the sign-in screen, and the chat history is cleared.
2. Sign in with the email and password. Expected: signed in again.

## 5. Forgot password / Quên mật khẩu (2 min)

1. Sign out. On sign-in tap "Forgot password", enter the email.
2. Say: "The reply is the same for an unknown address, so nobody can find out who has an account."
3. Enter the emailed code and a new password. Expected: signed in or sent back to sign in; the new password works, the old one does not.

## 6. Wrong-code lockout / Nhập sai mã quá nhiều (1 min, explain, do not perform)

Say it, no need to run it:

- Codes last 5 minutes. One address can be sent 3 codes per 15 minutes and 10 per day (send cap); over that, nothing is sent and the answer looks the same.
- After 10 wrong codes in 24 hours for one address, checking is refused (429 `TOO_MANY_FAILED_CODES`): the fail cap.
- It counts only when a code was really issued, so an attacker guessing at your address with no code pending cannot lock you out.
- Per-IP rate limits sit on top of both. Behind a proxy `TRUST_PROXY_HOPS` must be set, otherwise spoofed `X-Forwarded-For` headers are ignored.

## 7. Offline message / Mất kết nối (1 min)

1. Stop the API (Ctrl+C) or unplug the USB cable (airplane mode only if you use the LAN address).
2. Try to sign in or send a chat message. Expected: a clear network message, not "wrong password" and not a sign-out.
3. Restart the API and retry. Expected: it works again.

## 8. What is postponed / Chưa làm (1 min)

- **Phone/SMS sign-in:** built and tested, hidden in the app. No free SMS provider for Vietnamese numbers (decided 2026-12-21). It turns on with `EXPO_PUBLIC_PHONE_SIGNIN=on` plus `SMS_ENDPOINT` and `SMS_TOKEN` on the API.
- **Google sign-in:** implemented; shown only when the Google client IDs are configured. Say whether it is on for this demo.
- **HTTPS:** the LAN demo uses plain http, so credentials cross the local network unencrypted. Real use needs HTTPS (ADR-0005).
- **Gmail limit:** about 500 emails a day, enough for a demo.
- Why Better Auth on our own Hono API and not Firebase: see [ADR-0005](adr/0005-accounts-with-better-auth.md).

## If something goes wrong / Nếu có sự cố

| Symptom | Fix |
| --- | --- |
| "Cannot reach the server" on a USB phone | Re-run both `adb reverse` commands. |
| No email arrives | Check spam; check the API log; confirm the Gmail app password; wait, the 3-per-15-minutes cap may apply. |
| 403 `INVALID_ORIGIN` on web | Add the page origin to `WEB_ORIGINS`. |
| Accounts answer 503 `AUTH_NOT_CONFIGURED` | `BETTER_AUTH_SECRET` or the Gmail keys are missing. |
