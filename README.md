# struct

A daily time-blocking planner for iPhone. The prototype shows the Day view from `designs/prototype-day.html` with a sample plan.

Built with Expo (React Native, TypeScript). No Mac is needed to develop, test on a phone, or release.

## Try it on your iPhone

1. Install **Expo Go** from the App Store.
2. Use Node 24 LTS (see `.nvmrc`) and npm. From the repo root, run
   ```sh
   npm ci
   npx expo start
   ```
   If your phone and computer are not on the same network, use `npx expo start --tunnel`.
3. Scan the QR code with the iPhone Camera app. It opens in Expo Go and reloads when code changes.

What to try:
- Tick tasks off with the circles.
- Tap **Earlier** to open the list of past tasks. Undone ones have **Later**, which moves them to the next free slot that fits.
- **Long-press today's date** and adjust the time to preview the day. Ticks and Later moves made at a preview time disappear when you tap Live, close the preview or change dates.
- The arrows step between days. Tap the date to follow today again. At midnight the live view opens an empty day. The sample plan stays on the date you launched the app.

The sample day is in memory, so ticks reset when the app reloads.

## Checks

Run `npm ci` in each new worktree, then `npm run verify` for the app checks. CI also runs `npm run test:db` separately.
It checks formatting, lints the app, runs strict TypeScript and the domain tests, checks SDK compatibility and exports the iOS bundle to `dist/`.
The SDK check needs network access. The export runs locally without signing or publishing.

Use `npm run format` to apply Prettier and `npm test` to run just the domain tests.

## Planner storage

Run `npm run test:db` with local Docker, Bash and OpenSSL. It starts a disposable Postgres 17 container on a random loopback port, applies `server/migrations/*.sql` in order, loads `server/seed.sql` and removes the container on exit. The fixtures are `user_alex` and `user_sam` on `2026-12-01`. No configured database is needed.

Parse incoming data with `src/domain/planner.ts` before using the account-scoped store in `server/store.ts`. Days use local YYYY-MM-DD keys and minutes from midnight. A new day starts at revision 0. Saving replaces one entire day if the revision matches and returns the next revision, or null on conflict. Preferences are defaults for unsaved days. Each block stores its own details and explicit completion, independent of the chunk library.

## Layout

- `src/domain/` contains plain TypeScript for Day state (`day.ts`), schedule validation and Later (`schedule.ts`), timeline layout and the sky gradient.
- `src/ui/`: the Day screen and its rows.
- `designs/`: the Paper exports, notes, and the HTML prototype the app follows.

## Releasing without a Mac

Expo's cloud build service (EAS) builds and signs the iOS app on its own Macs, using your Apple Developer account.

1. `npx eas-cli@latest login` (free Expo account).
2. `npx eas-cli@latest build:configure` to create `eas.json`, and set `ios.bundleIdentifier` in `app.json`.
3. `npx eas-cli@latest build -p ios --profile production`. Sign in to Apple when asked and let EAS create the certificates and provisioning profile.
4. `npx eas-cli@latest submit -p ios` uploads the build to App Store Connect.
5. In App Store Connect, add yourself (and Jess) to an internal TestFlight group, then install from the TestFlight app.

Internal TestFlight builds need no App Review. `eas update` can later push JavaScript-only changes to installed builds without a new binary.

## Timers and alerts

- Scheduled local notifications (`expo-notifications`) work in Expo Go, so block reminders can be prototyped without a new build.
- Live Activities and the Dynamic Island need native code. That means a development build (`eas build --profile development`), which also runs in the cloud. No Mac required.
