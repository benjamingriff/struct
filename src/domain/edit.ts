import type { Plan } from './planner.ts';
import { firstFree, locked, validSchedule } from './schedule.ts';
import { formatClock, formatDuration } from './time.ts';
import type { Block } from './types.ts';

const sorted = (blocks: Block[]) => [...blocks].sort((a, b) => a.start - b.start);
const at = (b: Block, start: number) => ({ ...b, start, end: start + (b.end - b.start) });
export const interval = (b: Block) => formatClock(b.start) + '–' + formatClock(b.end);

export type Choice = { label: string; blocks: Block[] };
export type Conflict = { reason: string; choices: Choice[] };
export type Proposal = Block[] | Conflict;

function nextSlot(day: Plan, draft: Block, from: number): Choice | null {
  const rest = day.blocks.filter((b) => b.id !== draft.id);
  const start = firstFree({ ...day, blocks: rest }, from, draft.end - draft.start);
  if (start === null) return null;
  const moved = at(draft, start);
  return { label: 'Move to ' + interval(moved), blocks: sorted([...rest, moved]) };
}

// The edit wins its requested time. Only flexible work in its way moves forward.
function shiftOthers(day: Plan, rest: Block[], draft: Block) {
  const reserved = [draft, ...rest.filter(locked)];
  const result = [...reserved];
  let cursor = day.wake;
  for (const b of rest) {
    if (locked(b)) continue;
    const start = firstFree({ ...day, blocks: reserved }, Math.max(b.start, cursor), b.end - b.start);
    if (start === null) return null;
    const shifted = at(b, start);
    result.push(shifted);
    cursor = shifted.end;
  }
  return sorted(result);
}

/** Draft times and title have been parsed. Return alternatives without changing the day. */
export function propose(day: Plan, draft: Block): Proposal {
  const rest = sorted(day.blocks.filter((b) => b.id !== draft.id));
  const blocks = sorted([...rest, draft]);
  if (validSchedule({ ...day, blocks })) return blocks;
  const hits = rest.filter((b) => b.start < draft.end && b.end > draft.start);
  const fence = hits.find(locked);
  const cause = fence ?? hits[0];
  const reason =
    draft.start < day.wake
      ? 'Day starts at ' + formatClock(day.wake)
      : draft.end > day.bed
        ? 'Bedtime is ' + formatClock(day.bed)
        : (cause.timing === 'clear' ? 'Time kept clear' : cause.title + (fence ? ' is fixed' : '')) + ' at ' + interval(cause);
  const choices: Choice[] = [];
  if (!fence && draft.start >= day.wake && draft.end <= day.bed) {
    const shifted = shiftOthers(day, rest, draft);
    if (shifted) choices.push({ label: 'Review new times', blocks: shifted });
  }
  const end = Math.min(hits[0]?.start ?? day.bed, day.bed);
  if (draft.start >= day.wake && end > draft.start) {
    choices.push({ label: 'Shorten to ' + formatDuration(end - draft.start), blocks: sorted([...rest, { ...draft, end }]) });
  }
  const next = !locked(draft) && nextSlot(day, draft, draft.start);
  if (next) choices.push(next);
  return { reason, choices };
}

/** Reflow from the first change, keeping independent starts across gaps and locks. */
export function reorder(day: Plan, id: string, before: string | null, now = -1): Proposal | null {
  const original = sorted(day.blocks);
  const old = original.findIndex((b) => b.id === id);
  if (old < 0 || locked(original[old])) return null;
  const list = original.filter((b) => b.id !== id);
  const index = before === null ? list.length : list.findIndex((b) => b.id === before);
  if (index < 0 || index === old) return null;
  const moving = original[old];
  list.splice(index, 0, moving);
  const first = Math.min(old, index);
  // Only a downward swap within one continuous run can pull other work earlier.
  const pack = old < index && original.slice(old + 1, index + 1).every((b, i) => !locked(b) && original[old + i].end === b.start);
  const target = list[index + 1];
  const beforeLock = target && locked(target);
  let cursor = Math.max(now, beforeLock && first === index ? (list[first - 1]?.end ?? day.wake) : original[first].start);
  for (let i = first; i < list.length; i++) {
    const b = list[i];
    if (locked(b)) {
      if (cursor > b.start) {
        const next = nextSlot(day, moving, b.end);
        return {
          reason: b.title + ' stays at ' + formatClock(b.start) + '. Need ' + formatDuration(cursor - b.start) + ' more before it.',
          choices: next ? [next] : [],
        };
      }
    } else if (i === index) {
      // Inserting before a lock can use the opening immediately before its start.
      const start = beforeLock ? Math.max(cursor, target.start - (moving.end - moving.start)) : cursor;
      list[i] = at(b, start);
    } else list[i] = at(b, pack && i < index ? cursor : Math.max(b.start, cursor));
    cursor = list[i].end;
  }
  if (cursor > day.bed) return { reason: 'This runs past bedtime at ' + formatClock(day.bed) + '.', choices: [] };
  return list;
}
