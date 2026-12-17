# Planner architecture

## Current data paths

| Mode | Authoritative copy | What happens offline |
| --- | --- | --- |
| Personal planner | SQLite on this iPhone | Read and edit locally |
| Signed-in planner | Postgres behind the planner API | Previously cached days are read-only |
| Signed-in MCP | Same account planner through the API | A remote agent can change the server copy while the phone is offline |

The [personal planner](personal-planner.md) stores JSON documents by local date, a saved-date index, preferences and a chunk library in SQLite's key-value store. Unsaved dates take current wake and bed defaults. Placed blocks own their details. Editing a template leaves existing plans alone.

[Sign-in](mobile-auth.md) switches planners. It never uploads local plans automatically. [Copy from this iPhone](import.md) previews eligible data, skips existing account records and leaves the phone's planner intact. Signing out returns to it. This is a one-way copy, separate from ongoing sync.

Mobile REST requests use session tokens. [Remote MCP](mcp.md) requires Clerk OAuth for the resource. The server derives ownership from the authenticated identity. An agent never receives database credentials.

## One action, one consistent day

A day has a local calendar date, minute offsets, stable block IDs and a revision. Read the revision, apply edits, validate the resulting schedule and save only if that revision still matches. A concurrent save means re-read and reconcile. See [local writes](../src/data/days.ts), [server writes](../server/store.ts) and the [schedule rules](../src/domain/schedule.ts).

Editing one task and saving a whole day atomically are compatible. For example, extend lunch by 15 minutes and move admin by 15 minutes. Check the final schedule against a fixed appointment and save both changes together or neither. For existing blocks, [`edit_blocks`](mcp.md#editing-blocks) applies the supplied fields by ID and preserves unrelated blocks, locks and omitted fields. To move a block without resizing it, supply both start and end. The existing MCP tools `set_day` and `update_day` replace the entire list when given blocks. Omitting an ID can remove even a locked block. Reserve replacement for intentional replanning.

## Proposed guest connection

This is a design to test. Today's MCP endpoint requires an account.

1. **Choose what to share.** Only start registration after the person requests an agent connection. Explain which dates and fields leave the phone, who can see them and when copies expire. Obtain consent before sharing. Leave unselected dates and history on the device.
2. **Pair.** Create a pseudonymous planner ID and a device credential protected by the iOS Keychain. Prove possession and approve the client on the phone through a short-lived pairing request. Test an [OAuth-compatible MCP flow](https://modelcontextprotocol.io/specification/latest/basic/authorization) with scoped, revocable grants. A planner ID alone never grants access.
3. **Share a snapshot.** Keep SQLite authoritative. The proposed Railway API stores a bounded copy of permitted data in Postgres with its source revision and freshness. The remote agent reads that copy through MCP. The plan may contain personal information even without an email address.
4. **Propose.** Store the agent's suggested edits against the shared revision. While the phone is offline, report them as pending. Do not claim the phone has applied the changes or set an alarm.
5. **Review on the phone.** Fetch pending edits on return. Show what changes. Validate dates, locks, completion and the current revision before applying. Reject or reconcile stale proposals. Support dismiss and undo. Only schedule authorised alerts after the local save succeeds.
6. **Disconnect.** Revoke access, offer deletion of hosted guest data and expire abandoned copies. Keep the local plan usable. A guest connection provides no recovery guarantee if the phone is lost.

### Decisions before rollout

- Which dates and fields are shared, how fresh is the snapshot, and how long do snapshots, proposals and backups live?
- Can a phone approve and revoke a real connector without a Clerk login? Prove isolation between two phones and test expired, reused and cancelled pairing requests.
- How should an existing guest link to an account without overwriting either planner? What happens on reinstall?
- Set request and storage limits, cost alerts and deletion checks. Exclude task content and credentials from logs.

## Device work ahead

Prototype [local notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/) in Expo Go. Test reminders separately from [AlarmKit](https://developer.apple.com/documentation/AlarmKit/scheduling-an-alarm-with-alarmkit) alarms on iOS 26 and later. Ask for permission on first use. Reconcile the device's scheduled alerts with saved plans after changes and on restart. A database transaction cannot guarantee that iOS accepted an alarm.

[Expo Widgets](https://docs.expo.dev/versions/v58.0.0/sdk/widgets/) is a candidate for Live Activities. Test it in a development build, outside Expo Go. Native dependencies or extensions need a compatible [new build](ios.md). Test the Lock Screen on a real phone.

Move to indexed SQLite tables when we need to query pending work or reconcile alerts across dates. Preserve IDs, revisions, bounds, ticks, saved templates and preferences during migration. Test interrupted upgrades and years of local data. Showing a fresh day and deleting stored history are separate decisions.
