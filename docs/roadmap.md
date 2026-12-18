# Roadmap

Use the [product brief](product.md) to evaluate requests and the [launch checklist](launch.md) to decide when to ship. Move items as the behaviour is verified. Priorities describe intent, not delivery dates.

## Implemented

Day shows progress and explicit completion. Tap to edit with linked time wheels, reusable chunks, fixed starts and protected breaks. Hold to move or use Change order. Later, Clear day, Undo and Redo work on the same timeline. Swipe between today and future days. Local planning works offline. Configured builds offer Apple sign-in, a separate account planner, opt-in copying and authenticated MCP. The connected offline cache is read-only.

The server supports [targeted MCP edits](mcp.md#editing-blocks) for existing blocks. One request can extend lunch and move the next task together without replacing the rest of the day. Hosted connectors need a [server deployment](deploy.md) to pick up changes.

## Now

| Outcome | What to test |
| --- | --- |
| Make editing intuitive | Verify [direct editing](../designs/archive/direct-editing/README.md) on iPhone. Check VoiceOver, long holds, edge scrolling and cancellation. Confirm that ticking, scrolling and changing days never accidentally move a block. |
| Try a day and start over | Offer an optional interactive example from first use. Leaving it discards all demo changes. No real saves, uploads or alerts. When alerts land, cancel them for the cleared date and restore them on Undo. |
| Trust individual alerts | Choose start and finish independently. Default off, with a notification or an explicitly authorised alarm on supported phones. Test advance reminders, denial, moving, finishing, deleting, clearing, undo and clock changes. Never imply an unscheduled alarm is armed. |
| Prove guest agent access | Prototype phone approval with a real remote MCP client using test data. Test revocation, expiry, offline proposals and stale edits. Decide sharing scope and retention before any real data flows. See [proposed flow](architecture.md#proposed-guest-connection). |
| Prepare optional sync and release | Test Apple and add Google. Prove sign-out, recovery, deletion and account isolation. Work through naming, distribution, privacy and production readiness in parallel. |

## Next

- **Follow the day from the Lock Screen.** Prototype a Live Activity with current task, time remaining, progress and next block. Check the Dynamic Island, title privacy, overruns and stale displays when the app is closed.
- **Personalise in one place.** Preview black and daylight presets on a representative day. Try accent, type and density. Reset in one action. Keep the default usable without configuration.
- **Quiet feedback.** Try a subtle completion haptic and an opt-in morning planning reminder. Keep either easy to disable.
- **Improve local storage when needed.** Introduce indexed SQLite tables as pending proposals and scheduled alerts require them. Verify migration from existing plans, recovery, export and deletion.

## Later

Consider alternative timeline layouts, rail and free-time visibility, progress formats, custom colours, shareable themes, trusted agent automation and connector listings after testing. Revisit offline editing for signed-in accounts with a conflict policy. Defer other platforms and a tip jar if they would delay the core experience.

## Test over two weeks

1. Use the app daily. Record what blocked a task, what irritated someone and what they wished existed. Prototype the riskiest interactions and pairing first.
2. Implement approved designs, group native changes into a test build and repeat the same tasks with external testers. Use the [release checks](launch.md) to decide whether to submit or keep testing.
