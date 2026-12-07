import type { Minutes } from './time.ts';
import type { Block, DayPlan } from './types.ts';

/**
 * One row of the day list, from now until bedtime. `at` is the time of day the row
 * stands for; the background gradient is coloured from it. Spacer rows have none.
 */
export type Row =
  | { kind: 'wake'; key: string; at: Minutes }
  | { kind: 'bed'; key: string; at: Minutes }
  | { kind: 'label'; key: string; at: Minutes; current: boolean }
  | { kind: 'block'; key: string; at: Minutes; block: Block; current: boolean; progress: number; left: Minutes }
  | { kind: 'gap'; key: string; at: Minutes; from: Minutes; to: Minutes; fill: boolean }
  | { kind: 'now'; key: string; at: Minutes; until: Minutes }
  | { kind: 'spacer'; key: string };

export type DayView = {
  /** Blocks that have already ended, earliest first. Shown folded at the top. */
  earlier: Block[];
  /** The rest of the day, from now (or wake-up) to bedtime. */
  rows: Row[];
};

const byStart = (a: Block, b: Block) => a.start - b.start;

/**
 * Lay out a day as seen at `now`. Past blocks fold into `earlier`. The rest becomes
 * time labels above and below each block, with free-time gaps between them. The last
 * gap before bedtime is marked `fill` so the UI can stretch it to the bottom of the screen.
 */
export function buildDay(plan: DayPlan, now: Minutes): DayView {
  const { wake, bed } = plan;
  const earlier = plan.blocks.filter((b) => b.end <= now).sort(byStart);
  const upcoming = plan.blocks.filter((b) => b.end > now).sort(byStart);
  const rows: Row[] = [];
  let i = 0;
  const key = (k: string) => `${k}-${i++}`;

  const pushGap = (from: Minutes, to: Minutes, fill: boolean) => {
    if (to <= from) return;
    if (from === now && now > wake) {
      rows.push({ kind: 'now', key: key('now'), at: now, until: to });
      if (fill) rows.push({ kind: 'spacer', key: key('spacer') });
      return;
    }
    rows.push({ kind: 'gap', key: key('gap'), at: (from + to) / 2, from, to, fill });
  };

  if (now < wake) rows.push({ kind: 'wake', key: key('wake'), at: wake });
  let cursor = Math.max(now, wake);
  let lastLabel: Minutes | null = null;

  for (const block of upcoming) {
    if (block.start > cursor) {
      pushGap(cursor, block.start, false);
      lastLabel = null;
    }
    const current = block.start <= now;
    // Back-to-back blocks share one label rather than showing "10:00" twice.
    if (lastLabel !== block.start) rows.push({ kind: 'label', key: key('label'), at: block.start, current });
    const length = block.end - block.start;
    rows.push({
      kind: 'block',
      key: block.id,
      at: (block.start + block.end) / 2,
      block,
      current,
      progress: current ? (now - block.start) / length : 0,
      left: current ? block.end - now : length,
    });
    rows.push({ kind: 'label', key: key('label'), at: block.end, current: false });
    lastLabel = block.end;
    cursor = Math.max(cursor, block.end);
  }

  if (bed > cursor) pushGap(cursor, bed, true);
  else rows.push({ kind: 'spacer', key: key('spacer') });
  rows.push({ kind: 'bed', key: key('bed'), at: bed });

  return { earlier, rows };
}

/**
 * Move a block to the first free slot after now that fits its length. The search starts
 * at now rounded up to 5 minutes; a slot after another block starts when that block ends.
 * Returns the updated blocks, or null if nothing fits before bedtime.
 */
export function moveLater(plan: DayPlan, id: string, now: Minutes): Block[] | null {
  const target = plan.blocks.find((b) => b.id === id);
  if (!target) return null;
  const length = target.end - target.start;
  const busy = plan.blocks.filter((b) => b.id !== id && b.end > now).sort(byStart);
  let at = Math.ceil(Math.max(now, plan.wake) / 5) * 5;
  for (const b of busy) {
    if (b.start - at >= length) break;
    at = Math.max(at, b.end);
  }
  if (at + length > plan.bed) return null;
  return plan.blocks.map((b) => (b.id === id ? { ...b, start: at, end: at + length, done: false } : b));
}
