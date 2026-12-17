# Public release checklist

TestFlight currently uses staging. These are outstanding checks for a public release. Record evidence against the candidate build. Keep credentials, individual tester data and private business decisions outside the repo.

## Identity and distribution

- [ ] Decide the public name. Check similar planner names, App Store search, trade marks and domain availability before investing in artwork. Struct is a working name.
- [ ] Confirm publisher, public seller details, distribution territories, trader disclosures and rights to code, fonts, icons and screenshots. Decide repository visibility and verify CI and review coverage before changing it.
- [ ] Prepare original artwork and a small website with a real planning example, download link, support address, privacy policy, terms and agent setup instructions. Use a stable API domain for connector discovery.
- [ ] Explain what works free, offline and without registration. If offering tips, check store payment rules, agreements and tax setup separately. Keep the planner available without tips.

## Privacy and infrastructure

- [ ] Map personal, signed-in and guest data separately. Review SDK disclosures, privacy labels and in-app policy access against actual traffic. Never collect plan contents in diagnostics.
- [ ] Demonstrate explicit consent before sharing data with an agent, scope and freshness indicators, revocation and deletion of hosted data. Test account deletion, provider revocation, sign-out and loss of the device. Document retention, backup expiry and recovery limits. See [Apple's review guidelines](https://developer.apple.com/app-store/review/guidelines/) and [account deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/).
- [ ] Isolate production API, Postgres, auth, credentials and domains from [staging](deploy.md). Test Apple and Google callbacks and the exact MCP resource. Verify a token for one environment or account cannot access another.
- [ ] Restore a backup in isolation. Rehearse a failed migration and rollback. Exercise abuse controls, error reporting, storage quotas and spend alerts with disposable data.
- [ ] Confirm [build profile, environment and runtime](ios.md) against the intended API. Verify that TestFlight updates cannot reach production. Decide whether to enable production updates and rehearse recovery before doing so.

## Candidate on real iPhones

- [ ] Install cleanly and upgrade an existing planner. Test airplane mode, interruption during save, relaunch, midnight, daylight saving changes, travel and account switching. No lost plans or cross-account data.
- [ ] Exercise the [core workflows](roadmap.md) on small and large screens, with larger text, VoiceOver, Reduce Motion and without drag gestures. Check performance, battery and contrast.
- [ ] If shipping alerts, prove they fire at the revised time, stale alerts disappear, permission denial is honest and no sample task rings. Check Focus and Silent mode. Test Lock Screen privacy if shipping a Live Activity.
- [ ] Test a signed-in connector, an agent edit racing a phone edit, protected time and revocation. Confirm that direct writes reach the correct account.
- [ ] If shipping guest access, test phone pairing, review, dismissal, undo and withdrawal of access while the phone is offline.

## External test and submission

Recruit 10 to 20 testers, including people who never use an agent. Treat these as pilot targets, not measured results. Use observation and voluntary feedback.

- [ ] A new tester creates a first real block unaided in under a minute and can recover from a 15-minute overrun.
- [ ] Agent users connect unaided in under three minutes. At least nine of ten sample plans meet the constraints. Investigate every lost edit, unexpected alert or disclosure before release.
- [ ] At least half the group returns on three separate days. Review blockers and irritations before adding features.
- [ ] Prepare accurate screenshots, subtitle, description, keywords, category, age rating, export declarations and support and privacy URLs. Supply review instructions for local use and access to any account or connector features.
- [ ] Agree on final scope and obtain release approval. Record the build, commit, environment, support route and rollback plan.
