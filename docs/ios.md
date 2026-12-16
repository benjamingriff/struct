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
| Staging build profile | `testflight`: `production` with the EAS `preview` environment, so the app talks to staging | `eas.json` |
| Submit profiles | `production` and `testflight`, both to App Store Connect app `6848196432` | `eas.json` |
| Over-the-air updates | `expo-updates` from EAS Update, runtime version from the native fingerprint | `app.json` `updates.url`, `runtimeVersion` |
| Update channel | `testflight` builds only. `production` builds have no channel, so they never take an update | `eas.json` `build.testflight.channel` |

The marketing version is `version` in `app.json`. Raise it by hand when a release should show a new number in TestFlight.

## Check the config without building

```sh
npm run export:ios                                                # JS bundle into dist/, no signing or upload
npx eas-cli@latest config --platform ios --profile production     # resolved app.json and build profile
npx eas-cli@latest config --platform ios --profile testflight     # same for the staging build
npx eas-cli@latest build:inspect -p ios -s archive -o /tmp/struct-archive --force   # files a build would upload
```

None of these start a build or use Apple credentials. The upload skips gitignored files, so `.env*.local`, `node_modules/`, `dist/` and `ios/` stay on your machine.

## One-time Apple setup

These steps need your Apple Developer sign-in, so run them yourself. Re-running step 1 is safe: the menu shows what is already set up.

1. Register the bundle ID and create the provisioning profile:
   ```sh
   npx eas-cli@latest credentials --platform ios
   ```
   Choose `production`, then Build Credentials, then the option that sets up everything needed to build. Sign in to Apple when asked. If the Expo account already has a distribution certificate for your team, EAS offers it. Using it is fine, and Apple limits how many you can have. Back in the menu choose App Store Connect, then set up an API key for EAS Submit. Choose an existing key or let EAS make one.
2. Create the App Store Connect record at https://appstoreconnect.apple.com/apps: + → New App, platform iOS, bundle ID `com.benjamingriff.struct`, SKU `struct`. The name must be unique on the App Store and testers see it.
3. Open App Information and copy the Apple ID (a number). Add it to `eas.json` and commit:
   ```json
   "submit": { "production": { "ios": { "ascAppId": "<Apple ID>" } } }
   ```
   Without it, `eas submit` asks for an Apple sign-in to find or create the app.
4. In the app's TestFlight tab, add an Internal Testing group with yourself (and anyone with an App Store Connect role) and turn on automatic distribution.

## Release to TestFlight

From an up-to-date `main` with `npm run verify` passing, build against staging:

```sh
npx eas-cli@latest build --platform ios --profile testflight --auto-submit
```

`--auto-submit` picks the submit profile with the same name as the build profile, so this uploads with `submit.testflight`. Use `--profile production` instead to build with the EAS `production` environment's values. Both profiles share the bundle ID, signing and the remote build number, so both upload to the same TestFlight app with increasing build numbers.

This uses one of the free plan's monthly iOS builds. Expect the queue, about 20 minutes of building, then Apple's processing. If the build finishes but the upload fails, submit that build again by its ID (shown in the build log and on expo.dev) rather than rebuilding:

```sh
npx eas-cli@latest submit --platform ios --profile testflight --id <build id>
```

Once Apple emails that the build is processed, check it is listed in the Internal Testing group. If not, use Add Builds there. Install TestFlight on the iPhone and accept the invite. Internal builds need no App Review. TestFlight builds expire after 90 days.

## Ship JS changes to TestFlight over the air

A TestFlight build checks the `testflight` channel when it launches. It starts on the code it already has, downloads a new update in the background and runs it on the next cold start. Publish to it with the same EAS environment the build used, so the update also talks to staging:

```sh
npx eas-cli@latest update --platform ios --channel testflight --environment preview --message "<what changed>"
```

An update only reaches builds with the same runtime version. That version is a fingerprint of everything native: packages with native code, `app.json` (except `version`), the app icon, `.gitignore` and most `package.json` scripts. If it changes, the update gets a runtime version no installed build has, so it reaches nobody until a new build ships. Check before publishing:

```sh
npx expo-updates runtimeversion:resolve --platform ios                # fingerprint of this checkout
npx eas-cli@latest fingerprint:compare --build-id <build id>          # what differs from the installed build
```

EAS Build also refuses to build when its fingerprint differs from the one computed on your machine, so an update published from the commit a build was made from matches that build.

If an update breaks the app, `npx eas-cli@latest update:roll-back-to-embedded --platform ios --channel testflight` sends builds back to the code inside the binary. It rolls back one runtime version, so repeat it for each runtime that got the bad update. Building with a channel creates that channel on EAS if it does not exist yet.

Building with `--profile production` logs a warning that the build has no channel. That is intended: production builds ask EAS for updates without a channel, so they are never served `testflight` updates.

## Build-time settings

Sign-in reads `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` at build time (see [mobile-auth.md](mobile-auth.md)). Set them in the EAS environment the build profile uses: `preview` for `testflight` (staging values), `production` for `production`. `eas update --environment` reads them from there too. Local `.env*.local` files are never uploaded. Both values end up inside the app, so plain text visibility is fine:

```sh
npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value https://<staging api> --environment preview --visibility plaintext
npx eas-cli@latest env:set --name EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --value pk_test_... --environment preview --visibility plaintext
```

Leave them unset and the app keeps its plan on the device, and settings show sign-in as unavailable.
