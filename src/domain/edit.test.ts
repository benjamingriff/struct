/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleDay } from './sample.ts';
import { plan } from './planner.ts';
import { propose, reorder } from './edit.ts';
import type { Block } from './types.ts';

const day = { ...sampleDay(new Date()), date: '2026-12-01', revision: 1 };
const get = (id: string, blocks: Block[] = day.blocks) => blocks.find((b) => b.id === id)!;

test('Lunch +15 previews shifting flexible blocks around protected time without losing later gaps', () => {
  const lunch = { ...get('lunch'), end: 810, done: true };
  const change = propose({ ...day, blocks: [...day.blocks].reverse() }, lunch);
  assert.ok(!Array.isArray(change));
  assert.equal(change.choices.length, 3);
  for (const option of change.choices) plan.parse({ ...day, blocks: option.blocks });
  const [{ blocks }, shorter, later] = change.choices;
  assert.equal(get('lunch').end, 795);
  assert.deepEqual(get('lunch', blocks), lunch);
  assert.equal(get('inbox', blocks).start, 810);
  assert.equal(get('photos', blocks).start, 915);
  for (const id of ['clear', 'call', 'walk', 'dinner']) assert.deepEqual(get(id, blocks), get(id));
  assert.equal(get('lunch', shorter.blocks).end, 795);
  assert.equal(get('lunch', later.blocks).start, 915);
});

test('reorder recalculates from the first change, keeps unrelated gaps and protects locks', () => {
  const blocks = reorder(day, 'photos', 'inbox');
  assert.ok(Array.isArray(blocks));
  plan.parse({ ...day, blocks });
  assert.deepEqual(
    blocks.map((b) => b.start),
    [420, 480, 600, 750, 795, 840, 870, 885, 1050, 1095],
  );
  assert.equal(get('photos', blocks).start, 795);
  assert.equal(reorder(day, 'call', null), null);
  assert.equal(reorder(day, 'inbox', 'photos'), null);
  const clash = reorder(day, 'walk', 'inbox');
  assert.ok(clash && !Array.isArray(clash));
  assert.match(clash.reason, /14:30/);
  assert.equal(get('walk', clash.choices[0].blocks).start, 915);
  assert.equal(get('walk').start, 1050);
});

test('impossible moves and overruns return a reason, never a partial schedule', () => {
  const full = { ...day, bed: 1135 };
  const order = reorder({ ...full, blocks: [...full.blocks, { ...get('walk'), id: 'extra', start: 915, end: 1050 }] }, 'lunch', null);
  assert.ok(order && !Array.isArray(order) && order.choices.length === 0);
  const fixed = propose(day, { ...get('call'), start: 870 });
  assert.ok(!Array.isArray(fixed) && !fixed.choices.length);
  const end = propose(full, { ...get('dinner'), end: 1150 });
  assert.ok(!Array.isArray(end));
  assert.match(end.reason, /18:55/);
  assert.equal(end.choices.length, 1);
  assert.deepEqual(end.choices[0].blocks, day.blocks);
});

test('moving earlier uses the free interval before a lock, bounded by the live clock', () => {
  for (const timing of ['fixed', 'clear'] as const) {
    const fence = { ...get('call'), timing, start: 720, end: 780 };
    const scenario = { ...day, blocks: [get('admin'), fence, get('walk')] };
    const moved = reorder(scenario, 'walk', 'call');
    assert.ok(Array.isArray(moved));
    assert.deepEqual(
      moved.map((b) => b.start),
      [600, 690, 720],
    );
    assert.deepEqual(get('call', moved), fence);
    const tooLate = reorder(scenario, 'walk', 'call', 700);
    assert.ok(tooLate && !Array.isArray(tooLate));
    assert.match(tooLate.reason, /10m more/);
  }
});

test('reorders across an opening leave Lunch in place, but back-to-back swaps work in either direction', () => {
  const sparse = { ...day, blocks: [get('admin'), get('lunch'), get('inbox')] };
  for (const [id, before] of [
    ['inbox', 'admin'],
    ['admin', 'inbox'],
  ]) {
    const result = reorder(sparse, id, before);
    assert.ok(Array.isArray(result));
    assert.equal(get('lunch', result).start, 750);
    plan.parse({ ...sparse, blocks: result });
  }
  assert.deepEqual(reorder(day, 'inbox', 'clear'), reorder(day, 'photos', 'inbox'));
  const current = reorder(sparse, 'inbox', 'lunch', 770);
  assert.ok(Array.isArray(current));
  assert.equal(get('inbox', current).start, 770);
});
