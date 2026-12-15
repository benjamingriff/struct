import { DAY_END } from './schedule.ts';
import { minutesOf } from './time.ts';
import type { Block } from './types.ts';

export type DayState = { today: Date; minute: number; selected: Date | null };
export const localDay = (d: Date, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);

export function dateKey(day: Date) {
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
}

export function startDay(clock: Date): DayState {
  return { today: localDay(clock), minute: minutesOf(clock), selected: null };
}

export function refreshDay(state: DayState, clock: Date): DayState {
  const today = localDay(clock);
  const minute = minutesOf(clock);
  if (+today !== +state.today) return { today, minute, selected: state.selected && state.selected > today ? state.selected : null };
  return minute === state.minute ? state : { ...state, minute };
}

/** Only today and future days are navigable. The title returns to the live day. */
export function navigateDay(state: DayState, step: -1 | 0 | 1): DayState {
  const date = step === 0 ? state.today : localDay(state.selected ?? state.today, step);
  return { ...state, selected: date <= state.today ? null : date };
}

export type Preview = { minute: number; blocks: Block[] };

export function nudge(preview: Preview, delta: number): Preview {
  return { ...preview, minute: Math.min(DAY_END - 1, Math.max(0, preview.minute + delta)) };
}

export function tick(blocks: Block[], id: string) {
  return blocks.map((b) => (b.id === id && b.timing !== 'clear' ? { ...b, done: !b.done } : b));
}
