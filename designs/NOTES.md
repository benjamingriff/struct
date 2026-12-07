# struct: design notes (phase 1)

Four iPhone artboards (393×852, exported at 2x → 786×1704 PNG), built in Paper.
Paper file: "struct — Day & Week designs" (https://app.paper.design/file/01M8GM6BH6N7AEHC08S98XNXDS)

| File | What |
|---|---|
| `A-recreation-day.png` | A: Tiimo-faithful Day view |
| `A-recreation-week.png` | A: Tiimo-style Mon–Fri Week view |
| `A-compact-day.png` | A: compact Day view, no tray (round 2) |
| `A-compact-day-v2.png` | A: compact Day, times above/below, one-line cards (round 3) |
| `A-compact-day-v3.png` | A: compact Day, centred date, Day/Week toggle, no tab bar, wake/bed markers (round 4) |
| `A-compact-day-v4.png` | A: compact Day, account + add buttons, icon-only wake/bed (round 5) |
| `B-adapted-day.png` | B: adapted Day view |
| `B-adapted-week.png` | B: adapted Mon–Fri Week view |

Sample data in all four: Tue 1 Dec 2026, week 30 Nov – 4 Dec, "now" at 9:41.

## Mobbin references

Tiimo iOS (day view only; Tiimo's iPhone app has no week view):
- Planned / timeline day view: https://mobbin.com/screens/2e5e28b9-c537-46b3-89fe-5d46c59fe6a3 (the same "Planned" pattern as the brief's 80dc6e32 link)
- Today, with Anytime/Morning/Day/Evening pills: https://mobbin.com/screens/d8727487-e395-45d8-b1bb-3d0600d8c434
- Today, Afternoon/Evening sections: https://mobbin.com/screens/99fb33c9-2192-48e1-ada9-a17d59149923
- Add task sheet with drag-handle sub-tasks: https://mobbin.com/screens/fcf39ab1-1c59-4b6c-b0dd-781663ca7b7a
- Widget with coloured duration bars: https://mobbin.com/screens/0bc1fe18-7ae2-4ab8-a67d-f394ce273687

Week-grid references, since Tiimo has none on iOS:
- Amie week: https://mobbin.com/screens/69b1c69c-76f8-4543-b8f3-b2ce67c7e1ac
- Outlook 3-day: https://mobbin.com/screens/7c44fcd6-a3a0-43c8-81a1-dac8619cf607
- Todoist calendar: https://mobbin.com/screens/d47e73a3-2711-4811-b66f-616f1c905bf3

## A: recreation

Elements taken from Tiimo:
- lilac-white ground
- serif day title with arrows
- floating round buttons
- `PLANNED (n)` caps pill
- time labels above white cards (left colour bar, tinted icon circle, check circle)
- dotted gap rows ("15m → Free")
- floating pill tab bar

Changes for struct:
- The tabs are Day / Week / Chunks, replacing To-do / Today / Focus / Me.
- The week view is a 5-column time grid that reuses Tiimo's card language, because Tiimo has no iOS week view to copy.
- Left out: Tiimo's mascot and its 3D emoji icons (simple line icons instead).

## A compact day (`A-compact-day.png`)

The day view from A, made to fit a whole day on one screen without scrolling:
- Removed the chunk tray, the `PLANNED (6)` pill (a section toggle copied from Tiimo that does nothing useful here) and the 1/7 badge.
- The header is left-aligned: "Tuesday" with the full date underneath. Day arrows and + sit on the right.
- A left time column shows a large bold start time with the end time below it, in 24h. This replaces the tiny "7:00 AM" labels.
- Cards are shorter (about 52px). Free time is shown as a one-line "2h free" gap row.
- The current block has a purple outline, a progress bar and "19m left". Its start time is purple too.
- Chunks are added from + or the Chunks tab. The drag-from-tray step is still to be designed.

### v2 (`A-compact-day-v2.png`)

- Times are back above and below each card, as in Tiimo, so cards span the full width. Labels are 13px semibold, up from 11px.
- Back-to-back blocks share one label (Deep work ends at 10:00 and Admin starts there).
- Gaps show as a slim dotted "15m free" line between the end and start times.
- Cards are one line: title and duration inline, with the icon and check on the right.
- Removed the colour bar and the "with Jess" detail. The icon carries the category. Ownership is not shown yet.

### v3 (`A-compact-day-v3.png`)

- Removed the bottom tab bar. A Day/Week segmented toggle sits above the date, so the timeline runs to the bottom of the screen.
- The date is one centred serif line ("Tuesday 1 December") with ‹ › arrows on either side. No year, no + button.
- Day bounds, as in Tiimo: a sunrise row "6:30 Wake up" at the top and a moon row "22:30 Bedtime" at the bottom, each with a hairline. Free time is counted to and from them.
- Open: with no tab bar, the chunk library and adding a chunk need a new entry point.

### v4 (`A-compact-day-v4.png`)

- The wake and bed markers are just icon + time. No label, no hairline.
- The top row is account (left), Day/Week toggle (centre), + add chunk (right). Account and + line up above the ‹ › arrows.

### Prototype (`prototype-day.html`)

Interactive version of v4 for testing two ideas. It has a time slider and a Play button.
- **Earlier today:** past tasks fold into one section at the top. "Everything, folded" shows a single summary row ("2 done · 1 not done") that opens into a compact list. "Unfinished only" hides done tasks behind a count and keeps the ones not done, with Later (moves the task to the next free slot that fits) and ×.
- **Day gradient:** each row's background colour comes from its time. Brightness peaks at midday and falls off either side: cool pre-dawn navy, a rose and apricot sunrise, warm white at midday, a coral sunset, mauve dusk, violet night. The two darks are different on purpose. Labels turn light where the background goes dark, and opening Earlier pulls the morning colours back into view. The last free stretch before bedtime grows to fill the screen, so the gradient always runs to the bottom.
- Published at https://mgl6pegs7b3e.postplan.dev (public to anyone with the link).

## B: adapted (what changed vs A)

**Palette**: the alpine scene, with snow white `#FFFFFF`, frost `#F1F4F3` and evergreen ink `#123B32` as the single anchor colour. Chunks use solid tints from the same scene: sunrise `#FFD3B0`, glacier `#BFE3EE`, lichen `#E8EBA0`, moss `#CFE5C9`, heather `#D9CBF2` and rosehip `#F6C9C0`. A uses lilac/periwinkle pastels on a lilac-white ground.

**Type**: Bricolage Grotesque 800 for display ("Tue 1", "Wk 49") and 700 for block titles, with Manrope for UI text and times. A uses DM Serif Display with Inter.

**Block styling**:
- Blocks are solid-filled tiles with no white card, no left bar and no icon circle.
- Block height equals duration (56px per hour in Day).
- Each block has a 6-dot grip, B/J owner avatars and a resize nub on the bottom edge.
- A done block is struck through with an ink check.

**Layout tweaks**:
- The tab bar is gone. A Day/Week segmented toggle sits in the top bar and B/J avatars sit top right.
- The date is a big left-aligned display numeral with a summary line ("6h 15m planned · 3h free").
- A Mon–Fri strip under the date shows a load bar for each day.
- Day is a real time rail with a "now" line and an hour gutter, where A is a list with time labels.
- The chunk drawer is a dark evergreen sheet. In Day its tiles are height-scaled by duration, so a 2h chunk looks bigger than a 30m one. Week uses a compact single row of chips.
- The Week grid shades the today column in frost and puts a load bar under each day.

## Drag and drop affordance (both)

- The source chunk leaves a dashed ghost in the tray/drawer.
- The lifted copy is tilted 2–4° with a deep shadow.
- The target slot gets a dashed outline with its time, and in Week a dark time tooltip ("Fri · 10:00–12:00", "Thu 11:30–12:00").

## Small decisions

- 2x PNG export, so files are iPhone-resolution.
- All sample data is one shared plan. B/J avatars show who a block belongs to, since the app is for two people. Walk Loic and Lunch are shared.
- 24h times in B and 12h in A, to match each look. Pick one before build.
