# Struct design history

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
