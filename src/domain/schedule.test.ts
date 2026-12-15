/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveLater, validSchedule } from './schedule.ts';
import { sampleDay } from './sample.ts';

const at = (hh: number, mm = 0) => hh * 60 + mm;
const date = new Date(2026, 11, 1);

test('moveLater puts a missed block in the first gap that fits', () => {
  const now = at(10, 40);
  const plan = sampleDay(date);
  const blocks = moveLater(plan, 'admin', now);
  const admin = blocks?.find((b) => b.id === 'admin');
  assert.deepEqual(admin && [admin.start, admin.end, admin.done], [at(10, 40), at(11, 10), false]);
});

test('moveLater skips gaps that are too short and gives up past bedtime', () => {
  const plan = sampleDay(date);
  // At 18:05 the 15 minute gap before dinner is too short for a 30 minute block.
  const moved = moveLater(plan, 'admin', at(18, 5));
  assert.equal(moved?.find((b) => b.id === 'admin')?.start, at(18, 55));
  assert.equal(moveLater(plan, 'admin', at(22, 10)), null);
});

test('adjacent blocks are valid in either order, including midnight boundaries', () => {
  const first = { id: 'first', start: 0, end: 60 };
  const last = { id: 'last', start: 60, end: 1440 };
  const plan = { wake: 0, bed: 1440, blocks: [last, first] };
  assert.ok(validSchedule(plan));
  assert.deepEqual(plan.blocks, [last, first]);
  for (const invalid of [
    { start: 59 },
    { start: 60.5 },
    { start: NaN },
    { end: 60 },
    { end: 59 },
    { end: 1441 },
    { id: 'first' },
    { id: '' },
  ]) {
    assert.equal(validSchedule({ ...plan, blocks: [first, { ...last, ...invalid }] }), false);
  }
  for (const bounds of [{ wake: -1 }, { bed: 1441 }, { bed: 0 }, { wake: 0.5 }, { bed: NaN }]) {
    assert.equal(validSchedule({ ...plan, ...bounds, blocks: [] }), false);
  }
  assert.equal(validSchedule({ ...plan, wake: 1 }), false);
  assert.equal(validSchedule({ ...plan, bed: 1439 }), false);
});

test('Later preserves duration, rounds now only, and allows an exact fit at bedtime', () => {
  const plan = sampleDay(date);
  const [, busy, missed] = plan.blocks;
  plan.blocks = [
    { ...missed, start: 400, end: 420 },
    { ...busy, start: 500, end: 527 },
  ];
  plan.bed = 547;
  const moved = moveLater(plan, missed.id, 481);
  assert.ok(moved);
  assert.deepEqual(moved[0], { ...plan.blocks[0], start: 527, end: 547 });
  assert.ok(validSchedule({ ...plan, blocks: moved }));
  assert.equal(moveLater({ ...plan, bed: 546 }, missed.id, 481), null);
  assert.equal(moveLater(plan, missed.id, 471)?.[0].start, 475);
  assert.equal(plan.blocks[0].start, 400);
  assert.equal(moveLater(plan, busy.id, 481), null);
  assert.equal(moveLater(plan, missed.id, NaN), null);
});
