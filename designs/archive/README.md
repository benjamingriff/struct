# Struct design history

## Direct editing on Day

[Approved design and prototypes](direct-editing/README.md) · [Day](direct-editing/day/day.png) · [Add](direct-editing/day/add.png) · [Block editor](direct-editing/day/quick.png) · [Time](direct-editing/day/time.png) · [Changes](direct-editing/day/saved.png) · [Clear day](direct-editing/day/confirm.png) · [Gap start](direct-editing/gap/393-0-start.png) · [Gap end](direct-editing/gap/393-0-end.png) · [Shorter preview](direct-editing/shorten/393-apreview.png) · [Confirmation](direct-editing/shorten/393-arelease.png)

The screenshots here come from the signed-off prototypes. The written decisions take precedence over the comparison controls and earlier interactions in the demos.

## Time pickers

We chose [A · Tabs](../time-picker/A.png): Start, End and Duration stay visible above one pair of snapping hour and minute wheels, with duration presets underneath. A new start keeps the duration. A new end or duration keeps the start. The other two options were [B · Rows](../time-picker/B.png) and [C · Pairs](../time-picker/C.png). Open the [self-contained prototype](../time-picker/index.html) offline to try all three.

The implemented editor in Expo Web at 393 × 852, from touch drags and taps on a temporary local fixture:

[Edit block](time-picker/edit.png) · [Icon choices](time-picker/icons.png) · [Add from a chunk](time-picker/add-chunk.png) · [One-off](time-picker/one-off.png) · [Kept clear](time-picker/kept-clear.png) · [End at 24:00](time-picker/end-midnight.png) · [Bedtime](time-picker/bedtime.png) · [Chunk duration](time-picker/chunk.png)

## Personal planner settings

We chose [A · Quick settings](../personal-planner/A.png): the top-left person icon opens a short panel over Day with wake-up, bedtime, reusable chunks and the optional account. The other two options were [B · Full page](../personal-planner/B.png) and [C · Expanded sheet](../personal-planner/C.png). Open the [self-contained prototype](../personal-planner/index.html) offline to click through every subflow. Its sign-in is simulated.

The implemented settings in Expo Web at 393 × 852, using the local fixture API and the fixture account `user_alex`:

[Settings](settings/root.png) · [Bedtime check](settings/bedtime.png) · [Chunks](settings/chunks.png) · [Edit chunk](settings/chunk.png) · [Sign-in unavailable](settings/unavailable.png) · [Signed out](settings/signed-out.png) · [Connected](settings/connected.png) · [Copy preview](settings/copy.png) · [Copied](settings/copied.png) · [Agent](settings/agent.png)

## Day progress concepts

We chose [A · Current task](../day-black/A-task.png). Day keeps Planning's layout and shows elapsed time under the current task or free interval. The other two options explore a whole-day bar.

The implemented Day screen in Expo Web at 393 × 852 shows [Lunch at 12:50](day-progress/lunch.png) and [free time at 16:00](day-progress/free.png).

[Compare the three designs](https://ktb8144kloy9.postplan.dev/v/1) or open the [self-contained mockup](../day-black/index.html) offline. The PNGs show a 393 × 852 pt layout at 2× with a simulated status bar.

- [A · Current task](../day-black/A-task.png)
- [B · Whole day](../day-black/B-day.png)
- [C · Both](../day-black/C-both.png), [between tasks](../day-black/C-free.png) and [in Planning](../day-black/C-planning.png)

The sample clock starts at 12:50, twenty minutes into lunch. Free time jumps to 16:00. Plan switches the layout for comparison. The editing controls are illustrative.

## App at bc345db

Expo Web captures at 393 × 852 from the editor walkthrough. The native status bar and home indicator are absent. To revisit the gradient, see [DayScreen](https://github.com/benjamingriff/struct/blob/bc345dba2edee701805fd4a9977ca8d323ab67d6/src/ui/DayScreen.tsx) and [sky](https://github.com/benjamingriff/struct/blob/bc345dba2edee701805fd4a9977ca8d323ab67d6/src/domain/sky.ts) at that commit.

[Day](bc345db/day.png) · [Earlier](bc345db/earlier.png) · [Planning](bc345db/plan.png) · [Editor](bc345db/editor.png) · [Library](bc345db/library.png) · [Drag](bc345db/drag.png) · [Review](bc345db/review.png) · [Applied](bc345db/applied.png)

## Earlier explorations

[Planning prototype](planning/planning.html) · [A · Compact](planning/planning-A-compact.png) · [B · Grid](planning/planning-B-grid.png) · [C · Ordered list](planning/planning-C-order.png)

[Day gradient prototype](../prototype-day.html) · [Original design notes](../NOTES.md)
