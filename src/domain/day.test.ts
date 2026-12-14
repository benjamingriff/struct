/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laterToday, navigateDay, previewTime, refreshDay, shownDay, startDay, toggleBlock } from './day.ts';

const lunch = new Date(2026, 11, 1, 12, 50);
const block = (state: ReturnType<typeof startDay>, id: string) => shownDay(state).plan.blocks.find((b) => b.id === id);

test('preview ticks and Later survive nudges but never change the live plan', () => {
  const live = toggleBlock(startDay(lunch), 'lunch');
  const preview = toggleBlock(previewTime(live, 15), 'lunch');
  const moved = laterToday(preview, 'admin');
  assert.ok(moved);
  const nudged = previewTime(moved, 15);
  assert.equal(block(nudged, 'admin')?.start, 795);
  assert.equal(block(nudged, 'lunch')?.done, false);
  assert.deepEqual(previewTime(nudged, null), live);
  assert.deepEqual(navigateDay(navigateDay(nudged, 1), -1), live);
  assert.equal(block(live, 'admin')?.start, 600);
  assert.equal(block(live, 'lunch')?.done, true);
});

test('demo completion follows the clock unless explicitly overridden, including an untick', () => {
  const state = startDay(lunch);
  assert.equal(block(state, 'run')?.done, true);
  assert.equal(block(previewTime(state, -360), 'run')?.done, false);
  const edited = laterToday(toggleBlock(state, 'run'), 'run');
  assert.ok(edited);
  const evening = refreshDay(edited, new Date(2026, 11, 1, 20));
  assert.equal(block(evening, 'run')?.done, false);
  assert.equal(block(evening, 'lunch')?.done, true);
  assert.equal(
    evening.demo.plan.blocks.some((b) => b.done),
    false,
  );
});

test('midnight switches live to an empty day even when the minute is unchanged on resume', () => {
  const state = previewTime(startDay(lunch), 60);
  const next = refreshDay(state, new Date(2026, 11, 2, 12, 50));
  assert.equal(next.preview, null);
  assert.equal(shownDay(next).now, 770);
  assert.equal(shownDay(next).plan.date.getDate(), 2);
  assert.deepEqual(shownDay(next).plan.blocks, []);
  assert.equal(laterToday(next, 'admin'), null);
});

test('a selected date stays put as the clock catches up and passes it', () => {
  const next = navigateDay(startDay(new Date(2026, 11, 31, 23, 59)), 1);
  assert.equal(shownDay(next).now, -1);
  const midnight = refreshDay(next, new Date(2027, 0, 1));
  assert.equal(shownDay(midnight).now, 0);
  const resumed = refreshDay(midnight, new Date(2027, 0, 2, 1));
  assert.equal(shownDay(resumed).now, 1440);
  assert.equal(shownDay(resumed).plan.date.getDate(), 1);
  assert.equal(shownDay(navigateDay(resumed, 0)).now, 60);
});
