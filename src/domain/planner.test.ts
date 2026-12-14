/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunk, plan, preferences } from './planner.ts';

test('parse complete local days and reject malformed blocks before checking the schedule', () => {
  const block = { id: 'a', title: 'Lunch', icon: 'bowl', start: 720, end: 765, done: false };
  const day = { date: '2028-02-29', revision: 0, wake: 390, bed: 1440, blocks: [block] };
  assert.deepEqual(plan.parse(day), day);
  for (const change of [
    { date: '2026-02-29' },
    { date: '2028-02-29T00:00:00Z' },
    { revision: -1 },
    { preview: true },
    { blocks: [{ ...block, id: null }] },
    { blocks: [{ ...block, done: undefined }] },
    { blocks: [block, { ...block, id: 'b' }] },
    { blocks: [{ ...block, title: ' ' }] },
  ]) {
    assert.equal(plan.safeParse({ ...day, ...change }).success, false);
  }
  assert.equal(preferences.safeParse({ wake: 600, bed: 600 }).success, false);
  assert.equal(chunk.safeParse({ id: 'a', title: 'Lunch', icon: 'bowl', duration: 0 }).success, false);
});
