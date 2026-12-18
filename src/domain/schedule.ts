import type { Minutes } from './time.ts';
import type { Block } from './types.ts';

export const DAY_END = 24 * 60;

type Slot = Pick<Block, 'id' | 'start' | 'end'>;
export type Schedule<T extends Slot = Slot> = {
  wake: Minutes;
  bed: Minutes;
  blocks: readonly T[];
};

/** Local, half-open intervals. 24:00 is only valid as an end. Input order doesn't matter. */
export function validSchedule({ wake, bed, blocks }: Schedule): boolean {
  if (!Number.isInteger(wake) || !Number.isInteger(bed) || wake < 0 || bed > DAY_END || wake >= bed) return false;
  const ids = new Set<string>();
  let cursor = wake;
  for (const { id, start, end } of [...blocks].sort((a, b) => a.start - b.start)) {
    if (!id.trim() || ids.has(id) || !Number.isInteger(start) || !Number.isInteger(end)) return false;
    if (start < cursor || start >= end || end > bed) return false;
    ids.add(id);
    cursor = end;
  }
  return true;
}

/**
 * Move a missed block to the first gap that fits. Round now up to five minutes,
 * then use exact block ends. Return null for an invalid move or no room today.
 */
export function moveLater<T extends Slot & Pick<Block, 'done' | 'timing' | 'unlocked'>>(
  plan: Schedule<T>,
  id: string,
  now: Minutes,
): T[] | null {
  if (!Number.isInteger(now) || now < 0 || now >= DAY_END || !validSchedule(plan)) return null;
  const target = plan.blocks.find((b) => b.id === id);
  if (!target || target.done || target.timing === 'clear' || locked(target) || target.end > now) return null;
  const length = target.end - target.start;
  const at = firstFree(plan, Math.ceil(now / 5) * 5, length);
  if (at === null) return null;
  return plan.blocks.map((b) => (b.id === id ? { ...b, start: at, end: at + length } : b));
}

export function locked(block: Pick<Block, 'timing' | 'unlocked'>) {
  return block.timing === 'fixed' || (block.timing === 'clear' && !block.unlocked);
}

export function withLock(block: Block, fixed: boolean): Block {
  if (locked(block) === fixed) return block;
  if (block.timing !== 'clear') return { ...block, timing: fixed ? 'fixed' : 'flexible' };
  const copy = { ...block };
  if (fixed) delete copy.unlocked;
  else copy.unlocked = true;
  return copy;
}

/** Earliest whole interval that fits, keeping existing starts and ends exact. */
export function firstFree({ blocks, wake, bed }: Schedule, from: number, length: number) {
  let at = Math.max(wake, from);
  for (const b of [...blocks].sort((a, b) => a.start - b.start)) {
    if (at + length <= b.start) break;
    at = Math.max(at, b.end);
  }
  return at + length <= bed ? at : null;
}
