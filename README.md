# struct

A daily time-blocking planner for iPhone. Day follows the plan. Tap Plan to unlock the ordered Planning list and Done to return.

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

The standalone app stores two local profiles in SQLite. Tap the initials to switch. Ada starts with a sample on the first launch date. Rory starts empty.

- Tick a task in Day, including tasks under Earlier. Time passing never completes it.
- In Planning, open Earlier and choose Later on an unfinished flexible task. Review the next available time before applying. Undo restores the schedule and keeps your ticks.
- In Planning, tap a free interval or Add block to schedule a reusable chunk, a one-off or protected time. Editing a copy leaves its template alone.
- Drag a grip or use Change order. Review the recalculated times before applying. Fixed starts and protected breaks stay put. Tap a block for exact start (HHMM or H:MM), duration in minutes, or removal. Turn off Fixed start before moving a locked task.
- Long-press today's date for a time preview. Preview ticks never save. Tap Live or change dates to leave.
- Navigate from today forward. Tap the date to return to today and reload. Nothing rolls into tomorrow automatically.

## Checks

Run `npm ci` in each new worktree, then `npm run verify` for the app checks. CI also runs `npm run test:db` separately.
It checks formatting, lints the app, runs strict TypeScript and the domain tests, checks SDK compatibility and exports the iOS bundle to `dist/`.
The SDK check needs network access. The export runs locally without signing or publishing.

Use `npm run format` to apply Prettier and `npm test` to run just the domain tests.

## Planner storage

Run `npm run test:db` with local Docker, Bash and OpenSSL. It starts a disposable Postgres 17 container on a random loopback port, applies `server/migrations/*.sql` in order, loads `server/seed.sql` and removes the container on exit. The fixtures are `user_alex` and `user_sam` on `2026-12-01`. No configured database is needed.

Parse incoming data with `src/domain/planner.ts` before using the account-scoped store in `server/store.ts`. Days use local YYYY-MM-DD keys and minutes from midnight. A new day starts at revision 0. Saving replaces one entire day if the revision matches and returns the next revision, or null on conflict. Preferences are defaults for unsaved days. Each block stores its own details and explicit completion, independent of the chunk library.

## Local planner API

Run `npm run api:local` with the same prerequisites as `test:db`. It starts a fresh seeded database and Hono on `http://127.0.0.1:8787`. It prints a REST and an MCP token for each fixture user. Send a REST token as `Authorization: Bearer <token>`. Tokens expire in one hour. Restarting resets the fixtures and keys. No Clerk account or environment file is required.

```sh
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/days/2026-12-01
```

| Request | Body and result |
| --- | --- |
| GET /days/:date | Returns a Plan. Unsaved dates have revision 0, current preferences and no blocks. |
| PUT /days | Send the full Plan including date and last read revision. Returns the saved Plan. |
| GET /preferences, PUT /preferences | Read or replace `{ wake, bed }`. |
| GET /chunks, PUT /chunks | List chunks or upsert one `{ id, title, icon, duration }`. Duration is in minutes. |
| DELETE /chunks/:id | Removes a template and returns 204. |

Types and strict schemas live in `src/domain/planner.ts`. A Plan contains `{ date, revision, wake, bed, blocks }`. Each block is `{ id, title, icon, start, end, done, timing? }`. Omitted timing means `flexible`. A `fixed` start stays put. A `clear` interval is protected and must have `done: false`. MCP preserves locks on existing IDs when timing is omitted. A full block list still removes omitted IDs, including locked blocks. Explicitly set `flexible` to unlock before moving a locked block. Assign a new block ID when scheduling a chunk. Send explicit completion only. Invalid requests return 400. On 409 reload the day and reconcile edits before saving again. Never automatically retry against a newer revision.

- **Mobile** creates `mobilePlanner(baseUrl, { userId, getToken })` from `src/data/planner.ts` for the active Clerk session. Pass the base URL without a trailing slash. Use `day(date)` and `saveDay(plan)` online. Read `cachedDay(date)` explicitly offline. It returns the last cached snapshot or null. Cache keys include server, account and date. Drop the adapter and displayed state on account change. Writes require a connection. HTTP failures throw `PlannerError` with a status code.
- **Auth** in `server/api.ts` verifies Clerk session tokens locally with the issuer and public key. REST routes accept only session tokens, so connector OAuth tokens get 401 there. Missing or invalid sessions return 401. The optional `X-Planner-Account` header protects against session changes (403 on mismatch). Only the verified user ID determines ownership.

For a clean offline test after restarting the disposable server, pass a fresh test cache as the third argument to `mobilePlanner`. The default SQLite cache keeps the highest revision for each day, which can outlive a reset of the local fixtures.

Pass a signed-in `connection` prop with `{ baseUrl, userId, getToken }` to App to use the mobile adapter instead of local profiles. The host provides the session and a stable callback that always returns the current token. No sign-in or credentials ship with the app. Cached days are read-only when offline. A failed or conflicting save requires reloading before editing again. Run `npm run verify` and `npm run test:db` to check the app, auth, service, HTTP round trips and conflict handling.

## Local planner MCP

With `npm run api:local` running, connect a Streamable HTTP client to `http://127.0.0.1:8787/mcp`. Send `Authorization: Bearer <token>` on every request using a printed MCP token. /mcp accepts only Clerk OAuth access tokens issued for its exact URL, never the app's session tokens. Each token acts for the same Clerk user as the app. Tool arguments never select an account. [Remote MCP](docs/mcp.md) covers OAuth discovery, the token rules and the Clerk and connector setup.

To try the SDK from the repo root, put a printed MCP token in the `TOKEN` environment variable and run the following with `node --input-type=module` on stdin.

```js
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const client = new Client({ name: 'local-example', version: '1' });
await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:8787/mcp'), {
  requestInit: { headers: { Authorization: 'Bearer ' + process.env.TOKEN } },
}));
console.log(await client.callTool({ name: 'get_day', arguments: { date: '2026-12-01' } }));
await client.close();
```

| Tool | Arguments and result |
| --- | --- |
| `get_day` | Pass `{ date }` to read a Plan and its revision. |
| `set_day` | Send the entire Plan in one atomic write. Returns the saved Plan with its new revision. |
| `update_day` | Send `date`, `revision` and at least one of `wake`, `bed`, `blocks`. Omitted fields stay unchanged. A supplied list replaces all blocks. Returns the saved Plan. |
| `list_chunks` | No arguments. Returns `{ chunks }`. |
| `create_chunk` | Pass `{ title, icon, duration }` to create a template with a new ID. Returns the template. |
| `get_preferences` | No arguments. Returns the default `{ wake, bed }`. |

Resolve “tomorrow” in the person's local calendar and send YYYY-MM-DD. Use whole minutes from midnight, unique block IDs and non-overlapping intervals within wake and bed. Read the day first and preserve completion when revising it. On a tool error (`isError`), inspect the text. For `revision_conflict`, call `get_day` again and reconcile the person's changes before submitting a new plan.

`npm run test:db` exercises all six tools with the SDK client, two accounts and the mobile adapter, including a stale write after a phone edit. It also checks discovery and which tokens /mcp and REST refuse.

## Layout

- `src/domain/` contains plain TypeScript for Day state (`day.ts`), schedule validation and Later (`schedule.ts`) and timeline layout (`timeline.ts`).
- `src/ui/`: the Day and Planning screens, which share the timeline rows in `rows.tsx`.
- [Design archive](designs/archive/README.md) includes screenshots of Day and Planning, earlier designs and interactive prototypes.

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
