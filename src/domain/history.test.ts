/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historyFor, record, type DayHistory } from './history.ts';
import type { Plan } from './planner.ts';

const day: Plan = {
  date: '2026-12-17',
  revision: 1,
  wake: 420,
  bed: 1200,
  blocks: [
    { id: 'a', title: 'Inbox', icon: 'mail', start: 600, end: 645, done: true, timing: 'fixed' },
    { id: 'b', title: 'Break', icon: 'star', start: 690, end: 705, done: false, timing: 'clear' },
  ],
};

test('a shorter move and clear are atomic, ticks survive in both stacks and a new edit branches', () => {
  const moved: Plan = { ...day, revision: 2, blocks: [{ ...day.blocks[0], start: 660, end: 690, timing: 'flexible' }, day.blocks[1]] };
  const clear = { ...day, revision: 3, blocks: [] };
  const move = record(historyFor(new Map(), day), day.blocks, moved, 'edit');
  const cleared = record(move, moved.blocks, clear, 'edit');
  assert.deepEqual(cleared.undo.at(-1), moved.blocks);
  const restored = record(cleared, [], { ...moved, revision: 4 }, 'undo');
  assert.deepEqual(restored.undo.at(-1), day.blocks);
  const original = record(restored, moved.blocks, { ...day, revision: 5 }, 'undo');
  const ticked = { ...day, revision: 6, blocks: day.blocks.map((b) => ({ ...b, done: false })) };
  const tick = record(original, day.blocks, ticked, 'tick');
  assert.deepEqual(
    tick.redo.at(-1),
    moved.blocks.map((b) => ({ ...b, done: false })),
  );
  const redone = record(tick, ticked.blocks, { ...moved, blocks: tick.redo.at(-1)!, revision: 7 }, 'redo');
  assert.deepEqual(redone.redo, [[]]);
  const checked = record(redone, tick.redo.at(-1)!, { ...moved, revision: 8 }, 'tick');
  assert.deepEqual(checked.undo.at(-1), day.blocks);
  assert.deepEqual(record(checked, moved.blocks, day, 'edit').redo, []);
});

test('history only resumes for the same planner, date and revision', () => {
  const days = new Map<string, DayHistory>();
  days.set(day.date, { revision: 1, undo: [[]], redo: [day.blocks] });
  assert.equal(historyFor(days, day), days.get(day.date));
  assert.deepEqual(historyFor(new Map(), day).undo, []);
  assert.deepEqual(historyFor(days, { ...day, date: '2026-12-18' }).undo, []);
  assert.deepEqual(historyFor(days, { ...day, revision: 2 }), { revision: 2, undo: [], redo: [] });
});
