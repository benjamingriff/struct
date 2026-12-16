# Mobile account

The app works locally with no account. A build can optionally connect one Clerk account to the planner API. Sign-in starts only from Continue with Apple in settings (`src/ui/Settings.tsx`), never on its own.

## Build configuration

Both values are compiled in by Expo and are public. Set neither and the build is local-only: Clerk is never mounted. Its JavaScript is still bundled, and importing it installs Clerk's global `URL` and base64 polyfills.

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Planner API base URL, `http://` or `https://`, no query or credentials. A trailing slash is removed. |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | The instance's `pk_test_` or `pk_live_` key. |

If either is missing or malformed, the account is `unavailable` and the app stays local.

## Account API

`useAccount()` from `src/auth/AccountProvider.tsx` returns an `Account` (`src/auth/account.ts`):

| `status` | Fields |
| --- | --- |
| `unavailable` | None. No config, or App was given an injected `connection`. |
| `loading` | None. Clerk is starting. The app shows no planner meanwhile, so a signed-in person never sees or edits local plans by mistake. |
| `signedOut` | `connect()`, `pending`, `error` |
| `signedIn` | `user { id, name, email }`, `connection`, `signOut()`, `pending`, `error` |

- `connect()` runs Clerk's browser Apple flow (`useSSO`, `oauth_apple`). Closing the browser is not an error. It never uploads local data.
- `signOut()` ends the Clerk session, then removes that account's cached days from SQLite. The personal planner, old demo profile keys and other accounts are kept. A request already in flight when sign-out starts can still cache its day under the signed-out account. No other account can read it.
- `pending` is `'connect'`, `'signOut'` or null. A second call while one is pending does nothing.
- `error` is null, `{ code: 'missing_requirements', fields }` when Clerk needs more sign-up details, or `{ code: 'failed', cause }`. Starting a new action clears it.

`connection` is `{ baseUrl, userId, getToken }`, the shape `mobilePlanner` and `PlannerScreen` take. One object is kept per account. `getToken` reads the live Clerk session on every call, so tokens refresh, and returns null once a different account (or none) is signed in. The planner then gets 401 instead of another account's token.

## Planner selection

App picks the planner connection in this order:

1. A `connection` prop injected by a host or test. The build's own Clerk stays off and settings explain that sign-in is off.
2. The signed-in account.
3. Nothing while Clerk is `loading`.
4. The personal planner on the device.

PlannerScreen and the settings content are keyed by server and user, so any change of account remounts them and drops the previous adapter, displayed day, loaded settings and copy preview. Settings edit whichever planner is shown: the account's wake, bed and chunks when signed in, the device's otherwise.

## Settings

| Account | Connect account shows |
| --- | --- |
| `unavailable` | Unavailable. Continue with Apple is off, with the reason: no sign-in in this build, or a host connection. |
| `loading` | Day shows Starting your account… and settings can't open until Clerk has started. |
| `signedOut` | Optional. Continue with Apple calls `connect()`. Errors show under the button. |
| `signedIn` | Connected, with the email when Clerk has one. Copy from this iPhone, Connect an agent and Sign out. |

Connect an agent copies `<EXPO_PUBLIC_API_URL>/mcp` with `expo-clipboard`. That matches the server's `<PUBLIC_URL>/mcp` when the API URL is the bare public origin, as in staging. Copy from this iPhone follows [import.md](import.md).

## Native setup

- Plugins: `expo-secure-store` (Clerk's token and offline resource caches, with no Face ID usage string) and `expo-web-browser`. The `@clerk/expo` plugin is not used: it only adds the native Sign in with Apple entitlement and an Android hosted-auth callback, neither needed for the browser flow.
- Signed development and standalone builds redirect to `struct://sso-callback`, from `scheme: "struct"`. Verify sign-in on one of those. Expo Go is for local use only: it cannot verify custom scheme redirects.
- Clerk's update-required screen is turned off, so the dashboard's minimum version setting has no visible effect.
- Clerk's experimental resource cache is on, so Clerk can start offline from its last known state instead of staying `loading`.

## Checks

`npm test` covers config gating, connection precedence, the bound token callback, the Apple flow results and per-account cache removal. No Clerk instance, network or account is used.
