import { plan, type Plan } from './planner.ts';
import { locked, validSchedule, withLock } from './schedule.ts';
import { formatClock } from './time.ts';
import type { Block } from './types.ts';

export type Destination = {
  key: string;
  after: string | null;
  before: string | null;
  from: number;
  to: number;
  edge: 'start' | 'end';
};

export type Placement =
  { kind: 'full' | 'shorten'; block: Block; blocks: Block[] } | { kind: 'impossible'; reason: string } | { kind: 'unchanged' };

const duration = (b: Block) => b.end - b.start;
const shifted = (b: Block, by: number) => ({ ...b, start: b.start + by, end: b.end + by });

/** Build hit targets once against the original day, never the animated preview. */
export function destinations(day: Plan, draft: Block, now = -1): Destination[] {
  if (!Number.isInteger(now) || now < -1 || now >= day.bed || !validSchedule(day)) return [];
  const source = day.blocks.find((b) => b.id === draft.id);
  if (!source || source.start < now || !plan.shape.blocks.element.safeParse(draft).success) return [];
  if (!Number.isInteger(draft.start) || !Number.isInteger(draft.end) || duration(draft) <= 0) return [];

  const rest = day.blocks.filter((b) => b.id !== draft.id).sort((a, b) => a.start - b.start);
  const result: Destination[] = [];
  for (let i = 0; i <= rest.length; i++) {
    const next = rest[i];
    if (next && next.start < now) continue;
    const prev = rest[i - 1];
    const after = prev?.id ?? null;
    const before = next?.id ?? null;
    const from = Math.max(now, prev?.end ?? day.wake);
    const to = next?.start ?? day.bed;
    function add(edge: Destination['edge']) {
      result.push({ key: JSON.stringify([after, before, edge]), after, before, from, to, edge });
    }
    add('start');
    if (to - from > duration(draft)) add('end');
  }
  return result;
}

/** A shortening is only a proposal. Commit its blocks together after explicit acceptance. */
export function place(day: Plan, draft: Block, key: string, now = -1): Placement {
  const target = destinations(day, draft, now).find((d) => d.key === key);
  if (!target) return { kind: 'impossible', reason: 'This position is no longer available.' };
  const blocks = [...day.blocks].sort((a, b) => a.start - b.start);
  const old = blocks.findIndex((b) => b.id === draft.id);
  const [source] = blocks.splice(old, 1);
  const index = target.before === null ? blocks.length : blocks.findIndex((b) => b.id === target.before);
  const length = duration(draft);
  let start = target.edge === 'start' ? target.from : target.to - length;

  // A downward swap inside an unbroken run can use the vacated slot.
  // Never pull across a gap or a fixed start to make space.
  if (target.from === target.to && old < index) {
    const run = blocks.slice(old, index);
    if (run.every((b, i) => !locked(b) && b.start === (i ? run[i - 1].end : source.end))) {
      for (let i = old; i < index; i++) blocks[i] = shifted(blocks[i], -duration(source));
      start -= duration(source);
    }
  }

  // The space available is all slack up to the next immovable start or bed.
  let fence = index;
  let occupied = 0;
  while (fence < blocks.length && !locked(blocks[fence])) occupied += duration(blocks[fence++]);
  const limit = blocks[fence];
  const available = (limit?.start ?? day.bed) - occupied - start;
  if (available <= 0) {
    const reason = limit ? limit.title + ' is fixed at ' + formatClock(limit.start) : 'Bedtime is ' + formatClock(day.bed);
    return { kind: 'impossible', reason };
  }
  const end = start + Math.min(length, available);
  // An overlapping draft can keep its requested times but still move neighbours.
  if (start === draft.start && end === draft.end && start >= target.from && end <= target.to) return { kind: 'unchanged' };
  const placed = { ...draft, start, end };
  const block = start === source.start ? placed : withLock(placed, false);
  let cursor = end;
  for (let i = index; i < fence && blocks[i].start < cursor; i++) {
    blocks[i] = shifted(blocks[i], cursor - blocks[i].start);
    cursor = blocks[i].end;
  }
  blocks.splice(index, 0, block);
  return { kind: available < length ? 'shorten' : 'full', block, blocks };
}
