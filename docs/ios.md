# iOS release

struct ships to iPhone through TestFlight. EAS builds and signs the app on Expo's Macs, so every step runs from Linux. Releases are manual: nothing builds or submits on push.

| Setting | Value | Where |
| --- | --- | --- |
| Expo project | `@ben-jamin-griff/struct` | `app.json` `owner`, `extra.eas.projectId` |
| Bundle ID | `com.benjamingriff.struct` | `app.json` `ios.bundleIdentifier` |
| URL scheme | `struct` | `app.json` `scheme` |
| Devices | iPhone only | `app.json` `ios.supportsTablet: false` |
| Export compliance | No non-exempt encryption | `app.json` `ios.config.usesNonExemptEncryption: false` |
| Build number | Kept by EAS, +1 per build | `eas.json` `appVersionSource: remote`, `autoIncrement` |
| Build profile | `production`: App Store signing, EAS `production` environment, Node 24.22.0 | `eas.json` |

The marketing version is `version` in `app.json`. Raise it by hand when a release should show a new number in TestFlight.

## Check the config without building

```sh
npm run export:ios                                                # JS bundle into dist/, no signing or upload
npx eas-cli@latest config --platform ios --profile production     # resolved app.json and build profile
npx eas-cli@latest build:inspect -p ios -s archive -o /tmp/struct-archive --force   # files a build would upload
```

None of these start a build or use Apple credentials. The upload skips gitignored files, so `.env*.local`, `node_modules/`, `dist/` and `ios/` stay on your machine.

## One-time Apple setup

These steps need your Apple Developer sign-in, so run them yourself. The Expo account already holds a distribution certificate for team `9T7A67LLZ6` (valid to November 2027) and an Admin App Store Connect API key, `[Expo] EAS Submit 4Op_0MkSby`, made for feedr. struct reuses both. It has no iOS credentials of its own yet.

1. Register the bundle ID and create the provisioning profile:
   ```sh
   npx eas-cli@latest credentials --platform ios
   ```
   Choose `production`, then Build Credentials, then the option that sets up everything needed to build. Sign in to Apple when asked. Pick the existing distribution certificate rather than making a new one (Apple allows three). Back in the menu choose App Store Connect, then set up an API key for EAS Submit and select the existing key.
2. Create the App Store Connect record at https://appstoreconnect.apple.com/apps: + → New App, platform iOS, bundle ID `com.benjamingriff.struct`, SKU `struct`. The name must be unique on the App Store and testers see it.
3. Open App Information and copy the Apple ID (a number). Add it to `eas.json` and commit:
   ```json
   "submit": { "production": { "ios": { "ascAppId": "<Apple ID>" } } }
   ```
   Without it, `eas submit` asks for an Apple sign-in to find or create the app.
4. In the app's TestFlight tab, add an Internal Testing group with yourself (and anyone with an App Store Connect role) and turn on automatic distribution.

## Release to TestFlight

From an up-to-date `main` with `npm run verify` passing:

```sh
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

This uses one of the free plan's monthly iOS builds. Expect the queue, about 20 minutes of building, then Apple's processing. If the build finishes but the upload fails, submit that build again rather than rebuilding:

```sh
npx eas-cli@latest submit --platform ios --profile production --latest
```

Once Apple emails that the build is processed, check it is listed in the Internal Testing group. If not, use Add Builds there. Install TestFlight on the iPhone and accept the invite. Internal builds need no App Review. TestFlight builds expire after 90 days.

## Build-time settings

The app reads no environment variables yet. When it does, `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` go in the EAS `production` environment, which the build profile already uses. Local `.env*.local` files are never uploaded. Both values end up inside the app, so plain text visibility is fine:

```sh
npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value https://<api> --environment production --visibility plaintext
npx eas-cli@latest env:set --name EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --value pk_live_... --environment production --visibility plaintext
```

Leave them unset and the app keeps its on-device profiles.
