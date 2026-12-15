import type { Minutes } from './time.ts';
import type { Block, DayPlan } from './types.ts';

/**
 * One row of the day list, from now (or wake-up) until bedtime. A `now` row stands in
 * for the free time in progress: `since` is when that free time began, so `progress`
 * runs from 0 at `since` to 1 at `until`.
 */
export type Row =
  | { kind: 'wake' | 'bed'; key: string; at: Minutes }
  | { kind: 'block'; key: string; block: Block; current: boolean; progress: number; left: Minutes }
  | { kind: 'gap'; key: string; from: Minutes; to: Minutes }
  | { kind: 'now'; key: string; at: Minutes; since: Minutes; until: Minutes; progress: number };

export type DayView = {
  /** Blocks that have already ended, earliest first. Shown folded at the top. */
  earlier: Block[];
  /** The rest of the day, from now (or wake-up) to bedtime. */
  rows: Row[];
};

const byStart = (a: Block, b: Block) => a.start - b.start;

/**
 * Lay out a day as seen at `now`. Past blocks fold into `earlier`. The rest becomes
 * blocks with free-time gaps between them, ending at bedtime.
 */
export function buildDay(plan: Omit<DayPlan, 'date'>, now: Minutes): DayView {
  const { wake, bed } = plan;
  const earlier = plan.blocks.filter((b) => b.end <= now && b.timing !== 'clear').sort(byStart);
  const upcoming = plan.blocks.filter((b) => b.end > now).sort(byStart);
  // Free time in progress began when the last finished block ended, or at wake-up.
  const since = Math.max(wake, ...plan.blocks.filter((b) => b.end <= now).map((b) => b.end));
  const rows: Row[] = [];
  let i = 0;
  const key = (k: string) => `${k}-${i++}`;

  const pushGap = (from: Minutes, to: Minutes) => {
    if (to <= from) return;
    if (from === now) rows.push({ kind: 'now', key: key('now'), at: now, since, until: to, progress: (now - since) / (to - since) });
    else rows.push({ kind: 'gap', key: key('gap'), from, to });
  };

  if (now < wake) rows.push({ kind: 'wake', key: key('wake'), at: wake });
  let cursor = Math.max(now, wake);

  for (const block of upcoming) {
    if (block.start > cursor) pushGap(cursor, block.start);
    const current = block.start <= now;
    const length = block.end - block.start;
    rows.push({
      kind: 'block',
      key: `block-${block.id}`,
      block,
      current,
      progress: current ? (now - block.start) / length : 0,
      left: current ? block.end - now : length,
    });
    cursor = Math.max(cursor, block.end);
  }

  pushGap(cursor, bed);
  rows.push({ kind: 'bed', key: key('bed'), at: bed });

  return { earlier, rows };
}
