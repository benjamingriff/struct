import type { Minutes } from './time.ts';
import type { Block, DayPlan } from './types.ts';

const h = (hh: number, mm = 0): Minutes => hh * 60 + mm;

/** Default day bounds until wake and bed times are configurable. */
export const DEFAULT_WAKE = h(6, 30);
export const DEFAULT_BED = h(22, 30);

/** A day with nothing planned yet. */
export function emptyDay(date: Date): DayPlan {
  return { date, wake: DEFAULT_WAKE, bed: DEFAULT_BED, blocks: [] };
}

/**
 * Whether a sample block counts as done at `now` before the user ticks it either way:
 * blocks that are over are done, except Admin, which is left undone so "not done" shows.
 */
export function sampleDone(block: Block, now: Minutes): boolean {
  return block.end <= now && block.id !== 'admin';
}

/** The example day from the design prototype, with done states as seen at `now`. */
export function sampleDay(date: Date, now: Minutes): DayPlan {
  const blocks: Omit<Block, 'done'>[] = [
    { id: 'run', title: 'Morning run', start: h(7), end: h(7, 45), icon: 'run' },
    { id: 'deep', title: 'Deep work', start: h(8), end: h(10), icon: 'laptop' },
    { id: 'admin', title: 'Admin', start: h(10), end: h(10, 30), icon: 'mail' },
    { id: 'lunch', title: 'Lunch', start: h(12, 30), end: h(13, 15), icon: 'bowl' },
    { id: 'walk', title: 'Walk Loic', start: h(17, 30), end: h(18), icon: 'paw' },
    { id: 'dinner', title: 'Dinner prep', start: h(18, 15), end: h(18, 55), icon: 'pot' },
  ];
  return {
    date,
    wake: DEFAULT_WAKE,
    bed: DEFAULT_BED,
    blocks: blocks.map((b) => ({ ...b, done: sampleDone({ ...b, done: false }, now) })),
  };
}
