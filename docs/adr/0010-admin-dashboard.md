# 10. An admin dashboard, on this laptop only

Date: 2026-12-24

## Status

Accepted. Overturns ADR-0003 point 6 ("There are no staff screens") and the "admin tools" non-goal of the accounts spec. Number 8 is used by the unmerged booking work.

## Context

Running the service means commands with one shared key. Nobody can see that a source has been failing, manage an account, or enter an incident. The owner wants to run it for real, alone, from the laptop that runs the API.

## Decision

1. **A separate web app, `apps/admin`,** built with Vite and served by the API at `/admin`. It is not part of the Expo app, so passengers never download it.
2. **Local only.** Off unless `ADMIN_EMAILS` is set, and then only for loopback connections with a local `Host` and a matching `Origin`. Anything else gets the 404 of an unknown route, except that a local request with a foreign `Origin` gets 403 `ADMIN_ORIGIN`.
3. **Permission is a list in `.env`.** Operators sign in with an ordinary account whose verified email is on the list. No API can grant permission.
4. **Better Auth's `admin` plugin for bans, without its routes.** All of them are disabled; our routes do the work and log it.
5. **Every action leaves an audit entry,** in the same transaction, without a foreign key to the account.
6. **`/ops/*` and the CLIs stay,** for scripts and the defense.

## Considered options

- **Screens in the Expo app.** One code base, but admin code would ship to every passenger. Rejected.
- **react-admin or Refine.** Quick tables, but the screens here are status and actions, not CRUD, and both bring their own look. Rejected.
- **The plugin's own routes.** They include impersonation and setting passwords, and leave no log. Rejected.
- **A role column as the permission.** A bug that writes to `user` could then make an admin. Rejected. The plugin's `role` column exists and grants nothing.

## Consequences

- The dashboard cannot be opened from a phone or another machine. That would need HTTPS and a second factor.
- An operator needs an account with a password; one that only uses Google sets one through "Quên mật khẩu".
- `localhost` shares cookies between ports, so the passenger web in the same browser is signed in and out together with the admin page.
- `pnpm admin:build` must run before `/admin` shows anything but instructions.
