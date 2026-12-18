import { locked } from '../domain/schedule.ts';
import { formatClock, spokenDuration, spokenInterval, type Minutes } from '../domain/time.ts';
import type { Block } from '../domain/types.ts';

// What VoiceOver says for each row of Day. Visible text is too terse to hear: "45m" reads as metres.

/** A block or kept-clear row. `left` is set for the block in progress; `was` is its old start or length, spoken. */
export function blockLabel(block: Block, { left, was }: { left?: Minutes; was?: string | null } = {}) {
  const span = spokenInterval(block.start, block.end);
  const parts =
    block.timing === 'clear'
      ? ['Kept clear', span, locked(block) && 'locked']
      : [
          block.title,
          span,
          left !== undefined && 'now',
          left !== undefined && spokenDuration(left) + ' left',
          block.done && 'done',
          locked(block) && 'fixed start',
        ];
  return [...parts, was && 'was ' + was].filter(Boolean).join(', ');
}

/** Free time. The row in progress starts now. */
export function freeLabel(from: Minutes, to: Minutes, now: boolean) {
  if (now) return `Now ${formatClock(from)}, free until ${formatClock(to)}`;
  return `${spokenDuration(to - from)} free, ${spokenInterval(from, to)}, add block`;
}

export function markerLabel(kind: 'wake' | 'bed', at: Minutes) {
  return (kind === 'wake' ? 'Wake up ' : 'Bedtime ') + formatClock(at);
}
