import { emptyDay, sampleDay, sampleDone } from './sample.ts';
import { DAY_END, moveLater } from './schedule.ts';
import { minutesOf, type Minutes } from './time.ts';
import type { DayPlan } from './types.ts';

// The demo exists only on the launch date. A tick (including false) overrides its simulated completion.
type Demo = { plan: DayPlan; ticks: ReadonlyMap<string, boolean> };
export type DayState = {
  today: Date;
  minute: Minutes;
  selected: Date | null; // null follows the clock. An explicit selection stays on its calendar date.
  demo: Demo;
  preview: { demo: Demo; minute: Minutes } | null;
};

const localDay = (d: Date, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);

export function startDay(clock: Date): DayState {
  const today = localDay(clock);
  return { today, minute: minutesOf(clock), selected: null, demo: { plan: sampleDay(today), ticks: new Map() }, preview: null };
}

export function refreshDay(state: DayState, clock: Date): DayState {
  const today = localDay(clock);
  const minute = minutesOf(clock);
  if (+today !== +state.today) return { ...state, today, minute, preview: null };
  return minute === state.minute ? state : { ...state, minute };
}

/** Arrows move by calendar days. Tapping the title resumes following today. */
export function navigateDay(state: DayState, step: -1 | 0 | 1): DayState {
  const date = step === 0 ? state.today : localDay(state.selected ?? state.today, step);
  return { ...state, selected: +date === +state.today ? null : date, preview: null };
}

/** A time nudge forks the demo for this preview. Live discards the fork. */
export function previewTime(state: DayState, delta: Minutes | null): DayState {
  if (delta === null) return { ...state, preview: null };
  const { demo, minute } = state.preview ?? state;
  return { ...state, preview: { demo, minute: Math.min(DAY_END - 1, Math.max(0, minute + delta)) } };
}

export function shownDay(state: DayState) {
  const date = state.selected ?? state.today;
  const { demo, minute } = state.preview ?? state;
  const isToday = +date === +state.today;
  const now = isToday ? minute : date < state.today ? DAY_END : -1;
  if (+date !== +demo.plan.date) return { plan: emptyDay(date), now, isToday };
  const blocks = demo.plan.blocks.map((b) => ({ ...b, done: demo.ticks.get(b.id) ?? sampleDone(b, now) }));
  return { plan: { ...demo.plan, blocks }, now, isToday };
}

function editDemo(state: DayState, demo: Demo): DayState {
  return state.preview ? { ...state, preview: { ...state.preview, demo } } : { ...state, demo };
}

export function toggleBlock(state: DayState, id: string): DayState {
  const block = shownDay(state).plan.blocks.find((b) => b.id === id);
  if (!block) return state;
  const { demo } = state.preview ?? state;
  return editDemo(state, { ...demo, ticks: new Map(demo.ticks).set(id, !block.done) });
}

export function laterToday(state: DayState, id: string): DayState | null {
  const { plan, now, isToday } = shownDay(state);
  if (!isToday || !plan.blocks.some((b) => b.id === id && !b.done)) return null;
  // Move the raw block so simulated completion never gets saved into the plan.
  const { demo } = state.preview ?? state;
  const blocks = moveLater(demo.plan, id, now);
  if (!blocks) return null;
  return editDemo(state, { ...demo, plan: { ...demo.plan, blocks } });
}
