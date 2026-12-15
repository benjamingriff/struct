/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, navigateDay, nudge, refreshDay, startDay, tick } from './day.ts';
import { sampleDay } from './sample.ts';
import { moveLater } from './schedule.ts';
import { buildDay } from './timeline.ts';

const lunch = new Date(2026, 11, 1, 12, 50);
test('preview ticks stay on the fork across nudges, with no time-based completion', () => {
  const live = sampleDay(lunch);
  const preview = nudge({ minute: 770, blocks: tick(live.blocks, 'lunch') }, 120);
  assert.equal(preview.blocks.find((b) => b.id === 'lunch')?.done, true);
  assert.equal(live.blocks.find((b) => b.id === 'lunch')?.done, false);
  assert.equal(buildDay(live, 1300).earlier.filter((b) => b.done).length, 2);
});

test('Later skips locked time and cannot move a fixed task or reserve', () => {
  const day = sampleDay(lunch);
  assert.equal(moveLater(day, 'admin', 770)?.find((b) => b.id === 'admin')?.start, 915);
  for (const id of ['call', 'clear']) assert.equal(moveLater(day, id, 960), null);
  assert.deepEqual(tick(day.blocks, 'clear'), day.blocks);
  assert.equal(tick(day.blocks, 'call').find((b) => b.id === 'call')?.timing, 'fixed');
  assert.ok(!buildDay(day, 960).earlier.some((b) => b.id === 'clear'));
});

test('navigation follows local calendar boundaries and drops past selections on resume', () => {
  const live = startDay(new Date(2026, 11, 31, 23, 59));
  assert.equal(navigateDay(live, -1).selected, null);
  const next = navigateDay(live, 1);
  assert.equal(dateKey(next.selected!), '2027-01-01');
  assert.equal(navigateDay(next, 0).selected, null);
  const midnight = refreshDay(next, new Date(2027, 0, 1));
  assert.equal(midnight.selected, null);
  assert.equal(midnight.minute, 0);
  const resumed = refreshDay(next, new Date(2027, 0, 2, 23, 59));
  assert.equal(dateKey(resumed.today), '2027-01-02');
  assert.equal(resumed.selected, null);
});
