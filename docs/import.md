# Copy this iPhone into an account

After sign-in, a person can choose to copy their on-device personal planner into their account. Nothing runs automatically on sign-in. Copying only adds: anything the account already has stays as it is, and the device keeps all its data.

## Client

```ts
import { importable } from './src/data/transfer.ts';

const copy = importable(await personal.saved(today), today); // show its counts as the preview
const result = await remote.importLocal(copy); // after the person confirms
```

- `personal` is `personalPlanner(storage)` and `remote` is the signed-in `mobilePlanner`. The device is only read, never changed.
- Send exactly the value that was previewed, to the account it was previewed for. Discard it if the account or local date changes.
- `today` is the device's local date as `YYYY-MM-DD`. Days before it stay on the device. Today and later saved days are sent as new days (revision 0).
- `preferences` and `chunks` are sent only when saved. Null means still on the defaults and nothing is sent. A saved library is sent whole, which can include starter chunks after any edit, so the preview should show the real counts.
- Errors throw `PlannerError`: 401 for a missing or invalid session, 403 if the session changed to another account, 400 for an invalid request, 413 over the 5 MiB body limit. More than 1000 chunks or days fails validation before sending.

## In the app

Settings → Your account → Copy from this iPhone reads the device once with `prepareCopy`, which never loads days before today, and shows the counts: wake and bed (or Not saved), chunks and days from today on. Copy to account calls `sendCopy`, which sends that exact value only if the same account is still signed in on the same local date. Otherwise nothing is sent and a fresh preview is shown. The preview lives in the per-account settings content, so signing out or switching accounts discards it. After a copy the visible day and settings reload, and the account screen summarises what was copied and what the account already had.

## Result

```ts
{ preferences: 'copied' | 'skipped' | 'none', chunks: { copied, skipped }, days: { copied, skipped } }
```

`chunks` lists chunk IDs and `days` lists dates, in the order sent. `skipped` means the account already had that chunk ID, date or saved preferences. `none` means no preferences were sent. A retry after a lost response reports the earlier copies as skipped and changes nothing.

## Server

`POST /import` with `{ preferences: Preferences | null, chunks: Chunk[], days: Plan[] }`. The verified session decides the account. Unknown fields, duplicate chunk IDs or dates, more than 1000 chunks or days, and any invalid chunk or plan reject the whole request with 400. Day revisions are ignored and copied days start at revision 1.

Everything is inserted in one transaction with `on conflict do nothing`, so simultaneous copies, retries and a racing first save each write a key at most once. Rows are inserted in key order so concurrent copies cannot deadlock. No schema change.
