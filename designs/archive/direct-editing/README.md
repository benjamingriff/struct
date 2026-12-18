# Direct editing on Day · approved design, 17 December 2026

Use [B, the header layout and editor](day/struct-day.html) ([published version 2](https://vc9ozqw21q44.postplan.dev/v/2)) together with [A, the live gap preview](gap/struct-day.html) ([published version 1](https://ek2qcbs8mxmv.postplan.dev/v/1)). The two letters refer to different decisions. This record supersedes the initial comparison and earlier rounds. Follow the decisions below where the prototypes diverge. No further choice between A, B and C is needed.

## Day

- One black timeline. Keep the account at top left, date navigation, Earlier, progress, time rail, icons, durations, free intervals and completion circles. Keep Add block and the ellipsis at top right. Leave the bottom clear outside edits. Remove Plan, the Day label and dropdown, calendar control and Arrange blocks. No replacement mode switch or tutorial.
- Ellipsis opens Undo, Redo and destructive Clear day. No title, Cancel row or floating undo. Tapping outside a sheet closes it and consumes the touch.
- Confirm Clear day separately. Identify the selected day and number of blocks. Clear day removes all its blocks, including completed and protected ones. Cancel or tap outside leaves it untouched. Retain reusable chunks. One Undo restores the entire day, including completion.
- Add offers New one-off, Keep time clear (initially locked), quick adds for top chunks and All chunks. Tapping free time can prefill the start. Edit only the placed copy.

## One editor

A tap opens the same compact sheet from normal Day or while editing. Show icon and editable name, a bin for existing blocks, Time with the range, Change order, Fixed start and Save. A kept-clear interval can be edited or released. No Edit block heading, Back arrow, More options or second confirmation bar. Dismissing a draft returns to the prior Day state without saving.

Time opens compact linked Start, End and Duration wheels with duration shortcuts. No redundant title or arrow. **Time Done** returns to the unsaved draft. **Save** validates the result and commits every field and any move together. Reject invalid or overlapping results. **Day Done** ends the editing presentation and brings back completion circles.

## Editing and history

Keep the committed day, per-day undo and redo, original edit-session baseline, open draft and temporary drag preview separate. Opening a sheet or hovering makes no history entry.

- A saved edit, addition, deletion, clear or successful move enters or continues editing. Show grips instead of ticks and keep Undo, Redo and Done at the bottom. Use restrained purple cues relative to the session baseline, for example the previous start beside a changed time.
- Undo and redo keep editing active even at baseline. A new committed edit discards redo. Day Done keeps history reachable through the ellipsis. One move includes every shifted block, any unlocking and any accepted shortening in the same reversible action.
- Completion is unavailable through sheets, confirmations, holds, dragging and editing. A tick can never initiate a move.

## Gestures

Before the hold is recognised, normal scrolling or horizontal day navigation cancels it. A recognised hold shows grips and the editing toolbar immediately. Highlight the row and continue dragging with that same touch. Holding empty timeline space can expose the controls without selecting a row.

While moving, suppress native scrolling and day swipes. Track the finger. Scroll only near the edges, accelerating towards the edge. Re-evaluate destinations during auto-scroll. Stop immediately on release or cancellation. Ordinary scrolling remains available between drags. A cancelled, failed or unchanged drop restores the preceding state, including an existing editing session, without opening an editor or leaving a selection behind.

## Placement rules and acceptance examples

1. Compute destinations with the source removed, including its old space. For a free period, the upper half aligns the block to the start and the lower half aligns it to the end. If it fits exactly, offer one result.
2. Use the live preview. Show the proposed time range and remaining free duration in timeline order. As the finger crosses the midpoint, slide the task and free row smoothly past each other. Keep stable row identities and target bounds so the animation cannot trigger another swap. Release commits the preview. Omit demo tabs, instructions, Drop button, split options, proportional charts and extra destination dialogs.
3. A 45-minute Edit photos block in 14:00–16:00 lands at 14:00–14:45 with 75 minutes free afterwards, or at 15:15–16:00 with 75 minutes free beforehand. Studio call stays at 16:00. Pick the task up again to switch ends.
4. A person may deliberately move a fixed task or locked kept-clear interval. Only a successful change unfixes the moved item. Retain its identity and kind, including kept-clear status. Holding, cancelling, failing or dropping in place keeps the original lock. Undo restores position and lock. Never move a locked neighbour automatically.
5. Try to preserve duration first. A 45-minute block in a 30-minute gap pushes a flexible successor by 15 minutes. Propagate only the remaining displacement, consume free time, retain order and durations, and stop at fixed starts, protected intervals and day bounds. If full placement fails, apply no partial changes. Offer an explicit shorter duration when possible, for example 30 minutes before an immediate fixed start. Declining leaves the original day intact. Never silently shorten.
6. Change order provides the same destinations without a gesture. Include first and last, around blocks and both ends of gaps across the entire eligible day. Show resulting times and explain unavailable choices. Use the same lock, overflow and shortening rules. Return the selection to the draft until Save.

## Implementation notes and evidence

The current app encodes flexible, fixed and clear in one timing field. Moving a kept-clear interval must preserve its meaning even after its lock is removed. Review the local and server validators, MCP, cache and old-client compatibility together before changing that representation. Share the placement calculation between drag preview, release and Change order.

The design walkthrough covered touch, edge scrolling, cancellation, drafts, time wheels and undo/redo in browser emulation. The gap demo covered both ends, re-grabbing and undo/redo at three phone sizes. These are prototype results, not native device evidence. The earlier Arrange button, limited destinations, fixed-source restrictions and abrupt transitions are prototype limitations. Full cascading, shortening, fixed-source movement, complete destination coverage and smooth motion require implementation and device testing. The [shortening flow](shorten/shorten.html) is approved separately. Use **A · Block** ([published version 1](https://3iplsv5k3jrr.postplan.dev/v/1)). The three final choices are B for the Day shell, A for live gap placement and A for shortening.

## Shortening confirmation

Use a red outline around the entire proposed block, a subtly tinted background, the new time range and the original duration struck through beside the proposed shorter duration. The preview is tentative. On release, show the compact bottom sheet with icon, name, duration change and destination context. Its only visible action is **Shorten and Move**. No Cancel button. Tapping the dimmed timeline or dismissing accessibly consumes that action and restores the prior state without a save, unlocking or history entry. Preserve any existing editing session. For Change order within an editor draft, acceptance updates the draft until Save.

Example: Edit photos at 13:15–14:00 would move into 14:30–15:00 before a fixed Studio call. Show 45m → 30m. Dismissal leaves the original task intact, confirmation moves and shortens once, Undo restores both. A successful full-length placement never shows this prompt. The Clear day confirmation still has a Cancel action.

See the [drag warning](shorten/393-apreview.png) and [compact sheet](shorten/393-arelease.png).
