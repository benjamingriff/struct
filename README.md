# struct

A daily time-blocking planner for iPhone. Follow and edit your plan on one timeline.

Built with Expo (React Native, TypeScript). No Mac is needed to develop, test on a phone, or release.

[Product brief](docs/product.md) · [Roadmap](docs/roadmap.md) · [Architecture](docs/architecture.md) · [Launch checklist](docs/launch.md)

## Try it on your iPhone

1. Install **Expo Go** from the App Store.
2. Use Node 24 LTS (see `.nvmrc`) and npm. From the repo root, run
   ```sh
   npm ci
   npx expo start
   ```
   If your phone and computer are not on the same network, use `npx expo start --tunnel`.
3. Scan the QR code with the iPhone Camera app. It opens in Expo Go and reloads when code changes.

The app keeps one personal planner on the device in SQLite and needs no account or credentials. Tap the person icon at the top left for settings:

- **Wake up** and **Bedtime** set the bounds for days you haven't saved yet. Saved days keep their own times.
- **Reusable chunks** lists the templates available under Add block. Add, rename, change the icon or length, or delete them. Scheduled blocks keep their own details.
- **Connect account** is optional and only works in a build configured for sign-in. See [Accounts](#accounts).

## Day

- Tick a task, including tasks under Earlier. Time passing never completes it. Choose Later on a missed flexible task to review the next available time.
- Tap Add block or a free interval for a one-off, a copy of a saved chunk or a locked break. Editing a copy leaves its template alone.
- Tap a block to rename, change its icon, set a fixed start or remove it. Time links start, end and duration. Done on the wheels returns to the draft. Save applies the whole draft.
- Hold an upcoming block and drag it, or use Change order in its editor. Aim for the upper or lower half of a gap to align with its start or end. Flexible neighbours can shift. Deliberately moving a locked block unlocks it. Kept-clear time stays separate from tasks. A shorter move needs confirmation.
- Undo and Redo cover the whole change and preserve later ticks. Done on the timeline restores completion circles. The ellipsis also offers Undo, Redo and Clear day. Clearing removes every block on this date, including protected time and completed tasks. One Undo restores them. History lasts while the planner is open and resets for a day changed elsewhere.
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

Types and strict schemas live in `src/domain/planner.ts`. A Plan contains `{ date, revision, wake, bed, blocks }`. Each block is `{ id, title, icon, start, end, done, timing?, unlocked? }`. Omitted timing means `flexible`. A `fixed` start stays put. A `clear` interval must have `done: false`. It stays locked unless it has `unlocked: true`. Only clear intervals accept that flag. See [client compatibility and rollout](docs/personal-planner.md#rolling-out-movable-clear-time). MCP preserves locks on existing IDs when timing is omitted. A full block list still removes omitted IDs, including locked blocks. To move a fixed task, explicitly set `flexible`. For a kept-clear interval, retain `clear` and set `unlocked: true`. Assign a new block ID when scheduling a chunk. Send explicit completion only. Invalid requests return 400. On 409 reload the day and reconcile edits before saving again. Never automatically retry against a newer revision.

- **Mobile** creates `mobilePlanner(baseUrl, { userId, getToken })` from `src/data/planner.ts` for the active Clerk session. Pass the base URL without a trailing slash. Use `day(date)` and `saveDay(plan)` online. Read `cachedDay(date)` explicitly offline. It returns the last cached snapshot or null. Cache keys include server, account and date. Drop the adapter and displayed state on account change. Writes require a connection. HTTP failures throw `PlannerError` with a status code.
- **Auth** in `server/api.ts` verifies Clerk session tokens locally with the issuer and public key. REST routes accept only session tokens, so connector OAuth tokens get 401 there. Missing or invalid sessions return 401. The optional `X-Planner-Account` header protects against session changes (403 on mismatch). Only the verified user ID determines ownership.

For a clean offline test after restarting the disposable server, pass a fresh test cache as the third argument to `mobilePlanner`. The default SQLite cache keeps the highest revision for each day, which can outlive a reset of the local fixtures.

Pass a signed-in `connection` prop with `{ baseUrl, userId, getToken }` to App to use the mobile adapter instead of the personal planner. The host provides the session and a stable callback that always returns the current token. No sign-in or credentials ship with the app. Cached days are read-only when offline. A failed or conflicting save requires reloading before editing again. Run `npm run verify` and `npm run test:db` to check the app, auth, service, HTTP round trips and conflict handling.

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
| `edit_blocks` | Send `date`, `revision` and `edits`, a list of `{ id }` plus any of `title`, `icon`, `start`, `end`, `done`. Changes only those blocks in one atomic write and keeps locks. Prefer it for existing blocks. Returns the saved Plan. |
| `set_day` | Send the entire Plan in one atomic write. Returns the saved Plan with its new revision. |
| `update_day` | Send `date`, `revision` and at least one of `wake`, `bed`, `blocks`. Omitted fields stay unchanged. A supplied list replaces all blocks. Returns the saved Plan. |
| `list_chunks` | No arguments. Returns `{ chunks }`. |
| `create_chunk` | Pass `{ title, icon, duration }` to create a template with a new ID. Returns the template. |
| `get_preferences` | No arguments. Returns the default `{ wake, bed }`. |

Resolve “tomorrow” in the person's local calendar and send YYYY-MM-DD. Use whole minutes from midnight, unique block IDs and non-overlapping intervals within wake and bed. Read the day first and preserve completion when revising it. On a tool error (`isError`), inspect the text. For `revision_conflict`, call `get_day` again and reconcile the person's changes before submitting a new plan.

`npm run test:db` exercises all seven tools with the SDK client, two accounts and the mobile adapter, including a stale write after a phone edit. It also checks discovery and which tokens /mcp and REST refuse.

## Layout

- `src/domain/` contains plain TypeScript for Day state (`day.ts`), scheduling and Later (`schedule.ts`), placement (`placement.ts`), history (`history.ts`) and timeline layout (`timeline.ts`).
- `src/ui/`: the Day timeline, block editor, gesture handling and settings.
- [Design archive](designs/archive/README.md) includes the [approved Day interactions](designs/archive/direct-editing/README.md), earlier designs and interactive prototypes.

## Accounts

A build compiled with `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` offers Continue with Apple in settings. Without both, sign-in shows as unavailable and everything stays on the device. Signed in, the app shows the account's planner, and settings edit the account's wake, bed and chunks. The device's own planner is kept separately and comes back after sign-out.

- **Copy from this iPhone** previews saved wake and bed, the saved chunk library and days from today on, then copies exactly that on confirm. Anything the account already has is skipped. Nothing uploads automatically. See [docs/import.md](docs/import.md).
- **Connect an agent** copies the account's MCP address, the API URL plus `/mcp`. See [docs/mcp.md](docs/mcp.md).

Apple sign-in needs a signed build with the `struct` URL scheme. Expo Go and the web can't complete it. Details are in [docs/mobile-auth.md](docs/mobile-auth.md).

## Releasing

Releases go to TestFlight through EAS, from Linux. [docs/ios.md](docs/ios.md) covers the one-time Apple setup, the build command and the build-time settings for sign-in.

## Timers and alerts

Reminders, alarms and Live Activities are planned. See [device work ahead](docs/architecture.md#device-work-ahead) for the proposed approach and build implications.
