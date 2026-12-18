# Personal planner storage

`personalPlanner(storage)` in `src/data/days.ts` is the single on-device planner. Pass `Storage` from `expo-sqlite/kv-store`, or any `{ getItem, setItem }` with the same updater semantics in tests. It has the same `day`, `saveDay`, `cachedDay`, `chunks`, `preferences`, `savePreferences`, `saveChunk` and `deleteChunk` methods as `mobilePlanner`, so the UI can switch between them. App uses it whenever no account is signed in and no connection is injected, and settings edit its wake, bed and chunks.

- **Days** start empty at revision 0 with the current wake and bed preferences. Saving follows the API: send the revision you read, get the next one back, or a `PlannerError` with status 409 if the stored day moved on. A saved day keeps its own wake and bed when preferences change later.
- **Preferences** default to 06:30 and 22:30 until saved.
- **Chunks** start as a small starter library until the first save or delete. After that the stored list is the library, including an empty one. The list is ordered by ID. Deleting a missing ID leaves the list unchanged.
- **`cachedDay`** always returns null. The store is the source of truth.
- **`saved()`** returns only what the person saved: `{ preferences, chunks, days }`. `preferences` and `chunks` are null while still on the defaults. `days` lists every saved day by date. Pass a date, `saved(from)`, to skip reading days before it. Use it to offer an opt-in copy into a signed-in account with `importable` and `POST /import`, which never overwrites account data. See [import.md](import.md).

Keys are JSON arrays starting with `"personal"`: `["personal","day",date]`, `["personal","days"]` (the sorted index of saved dates), `["personal","preferences"]` and `["personal","chunks"]`. The retired Ada and Rory demo profiles used `["local",person,date]`. The app no longer shows them, and their keys are never read, written or removed. Corrupt stored values throw instead of being replaced.

## Rolling out movable clear time

A kept-clear interval always has `timing: "clear"` and `done: false`. It stays locked unless it has `unlocked: true`. Existing days need no migration. Only clear intervals accept the flag.

1. Roll out the API first. Clients sending `X-Planner-Unlocked-Clear: 1` read and write the complete day. Older clients see locked clear time on reads and save responses. The API restores the hidden flag on retained IDs that are still clear at the submitted revision. Converting one to a task wins. Removing a block still removes it, so an interval an older client removes and re-adds, for example with Release then Undo, comes back locked.
2. Release mobile support next. The personal planner, account cache and device import use the complete day. Older servers reject the new field.
3. Keep the compatible readers in any rollback, including OTA bundles. An older strict parser can reject a personal SQLite day or cached response containing the flag, even with a compatible server. An older server can also reject stored days. Roll back the editing UI independently or ship a forward fix. Preserve local data.
