import type { Plan } from './planner.ts';
import type { Block } from './types.ts';

export type DayHistory = { revision: number; undo: Block[][]; redo: Block[][] };
export type Action = 'edit' | 'tick' | 'undo' | 'redo';

// Each planner owns its own map. A reload may have picked up another writer's day.
export function historyFor(days: Map<string, DayHistory>, day: Plan): DayHistory {
  const previous = days.get(day.date);
  return previous?.revision === day.revision ? previous : { revision: day.revision, undo: [], redo: [] };
}

/** Advance only after a confirmed save. Completion changes follow surviving IDs in both directions. */
export function record(history: DayHistory, before: Block[], saved: Plan, action: Action): DayHistory {
  const { revision } = saved;
  const { undo, redo } = history;
  if (action === 'tick') {
    const done = new Map(saved.blocks.map((b) => [b.id, b.done]));
    const sync = (blocks: Block[]) =>
      blocks.map((b) => {
        const value = done.get(b.id);
        return b.timing === 'clear' || value === undefined || value === b.done ? b : { ...b, done: value };
      });
    return { revision, undo: undo.map(sync), redo: redo.map(sync) };
  }
  if (action === 'undo') return { revision, undo: undo.slice(0, -1), redo: [...redo, before] };
  return { revision, undo: [...undo, before], redo: action === 'redo' ? redo.slice(0, -1) : [] };
}
