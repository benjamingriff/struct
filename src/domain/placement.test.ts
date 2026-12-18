/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destinations, place } from './placement.ts';
import { plan, type Plan } from './planner.ts';
import { locked, moveLater, withLock } from './schedule.ts';
import { tick } from './day.ts';
import { buildDay } from './timeline.ts';
import type { Block } from './types.ts';

const item = (id: string, start: number, end: number, timing?: Block['timing']): Block => ({
  id,
  title: id,
  start,
  end,
  timing,
  icon: 'camera',
  done: false,
});
const photos = item('Edit photos', 795, 840);
const inbox = item('Inbox', 840, 870);
const studio = item('Studio call', 900, 930, 'fixed');
const day = (...blocks: Block[]): Plan => ({ date: '2026-12-01', revision: 1, wake: 420, bed: 1200, blocks });

function preview(input: Plan, draft: Block, before: string | null, edge = 'start', now = -1) {
  const saved = structuredClone(input);
  const target = destinations(input, draft, now).find((d) => d.before === before && d.edge === edge);
  assert.ok(target);
  const result = place(input, draft, target.key, now);
  assert.deepEqual(input, saved);
  if ('blocks' in result) plan.parse({ ...input, blocks: result.blocks });
  return result;
}

test('source removal exposes both ends including first and last, with one exact fit', () => {
  const lunch = item('Lunch', 750, 795);
  const input = day(studio, photos, lunch, inbox);
  assert.deepEqual(
    destinations(input, photos).map((d) => [d.from, d.to, d.edge]),
    [
      [420, 750, 'start'],
      [420, 750, 'end'],
      [795, 840, 'start'],
      [870, 900, 'start'],
      [930, 1200, 'start'],
      [930, 1200, 'end'],
    ],
  );
  assert.equal(preview(input, photos, inbox.id).kind, 'unchanged');
  const alone = day(photos);
  const last = preview(alone, photos, null, 'end');
  assert.ok(last.kind === 'full');
  assert.equal(last.block.end, alone.bed);
});

test('re-grab at 14:00 to switch ends of the same two-hour gap and leave 75 minutes free', () => {
  const call = item('Studio call', 960, 990, 'fixed');
  const source = item(photos.id, 1020, 1065);
  const first = day(item('Work', 780, 840), call, source);
  const start = preview(first, source, call.id);
  assert.ok(start.kind === 'full');
  assert.deepEqual(start.block, item(photos.id, 840, 885));
  const again = { ...first, blocks: start.blocks };
  assert.deepEqual(destinations(again, start.block), destinations(first, source));
  const end = preview(again, start.block, call.id, 'end');
  assert.ok(end.kind === 'full');
  assert.deepEqual(end.blocks, [first.blocks[0], item(photos.id, 915, 960), call]);
  assert.equal(preview({ ...again, blocks: end.blocks }, end.block, call.id, 'end').kind, 'unchanged');
});

test('push only the remaining overlap, using slack before a lock and keeping metadata', () => {
  const next = { ...item('Review', 900, 930), done: true };
  const later = item('Walk', 940, 960);
  const fixed = item('Call', 965, 980, 'fixed');
  const clear = item('Clear', 980, 990, 'clear');
  const input = day(photos, inbox, next, later, fixed, clear);
  const moved = preview(input, photos, next.id);
  assert.ok(moved.kind === 'full');
  assert.deepEqual(moved.blocks, [
    inbox,
    item(photos.id, 870, 915),
    { ...next, start: 915, end: 945 },
    { ...later, start: 945, end: 965 },
    fixed,
    clear,
  ]);
  const shorter = preview(day(photos, inbox, next, later, { ...clear, start: 960 }), photos, next.id);
  assert.ok(shorter.kind === 'shorten');
  assert.deepEqual(
    shorter.blocks.map((b) => [b.start, b.end]),
    [
      [840, 870],
      [870, 910],
      [910, 940],
      [940, 960],
      [960, 990],
    ],
  );
});

test('14:30 before a fixed Studio call needs explicit 45 to 30 minute shortening', () => {
  for (const timing of ['clear', 'fixed'] as const) {
    const source = { ...photos, timing };
    const input = day(source, inbox, studio);
    const result = preview(input, source, studio.id);
    assert.ok(result.kind === 'shorten');
    assert.deepEqual(result.blocks, [inbox, withLock({ ...source, start: 870, end: 900 }, false), studio]);
    assert.equal(locked(source), true);
    assert.equal(locked(result.block), false);
  }
});

test('only a successful move unlocks the source, even with a fresh draft or no room', () => {
  const stop = item('Stop', 930, 950, 'clear');
  for (const timing of ['clear', 'fixed'] as const) {
    const source = { ...photos, timing };
    const input = day(source, inbox, studio, stop);
    assert.equal(preview(input, source, inbox.id, 'end').kind, 'unchanged');
    const blocked = preview(input, source, stop.id);
    assert.ok(blocked.kind === 'impossible' && blocked.reason.includes(stop.title));
    assert.equal(place(input, source, 'missing').kind, 'impossible');
    const draft = { ...source, title: 'New title', icon: 'mail' as const, start: 700, end: 725 };
    const result = preview(input, draft, studio.id, 'end');
    assert.ok(result.kind === 'full');
    assert.deepEqual(result.blocks, [inbox, withLock({ ...draft, start: 875, end: 900 }, false), studio, stop]);
    assert.equal(locked(source), true);
    assert.equal(locked(result.block), false);
    assert.deepEqual(withLock(result.block, true), { ...draft, start: 875, end: 900 });
  }
});

test('a moved clear interval remains clear to validation, Earlier, completion and Later', () => {
  const clear = item('Break', 800, 830, 'clear');
  const input = day(clear, inbox);
  const moved = preview(input, clear, null);
  assert.ok(moved.kind === 'full');
  assert.deepEqual(moved.block, { ...clear, start: 870, end: 900, unlocked: true });
  assert.deepEqual(tick(moved.blocks, clear.id), moved.blocks);
  const result = { ...input, blocks: moved.blocks };
  assert.deepEqual(buildDay(result, 910).earlier, [inbox]);
  assert.equal(moveLater(result, clear.id, 910), null);
  for (const change of [{ done: true }, { timing: 'fixed' }, { timing: undefined }, { timing: 'flexible' }, { unlocked: false }]) {
    assert.equal(plan.safeParse({ ...input, blocks: [{ ...moved.block, ...change }] }).success, false);
  }
});

test('zero-width swaps use contiguous flexible work in either direction, never across a lock', () => {
  const fence = { ...studio, start: 870 };
  const input = day(item('Lunch', 750, 795), photos, inbox, fence);
  const down = preview(input, photos, fence.id);
  const up = preview(input, inbox, photos.id);
  assert.ok(down.kind === 'full' && up.kind === 'full');
  assert.deepEqual(down.blocks, up.blocks);
  assert.deepEqual(
    down.blocks.map((b) => b.start),
    [750, 795, 825, 870],
  );
  const blocked = day(photos, { ...inbox, timing: 'fixed' }, fence);
  assert.equal(preview(blocked, photos, fence.id).kind, 'impossible');
  const full = day(photos, studio, item('Work', 930, 1200));
  assert.equal(preview(full, photos, null).kind, 'impossible');
  assert.equal(preview(full, photos, 'Work').kind, 'impossible');
});

test('the clock bounds the first position, preserves current work and invalidates stale targets', () => {
  const input = { ...day(inbox, studio, photos), bed: 940 };
  const first = destinations(input, inbox, 810)[0];
  assert.deepEqual([first.after, first.before, first.from, first.to], [photos.id, studio.id, 840, 900]);
  assert.deepEqual(destinations(input, photos, 810), []);
  assert.equal(place(input, inbox, first.key, 841).kind, 'impossible');
  const last = preview(input, inbox, null);
  assert.ok(last.kind === 'shorten');
  assert.deepEqual(last.block, { ...inbox, start: 930, end: 940 });
  const atNow = preview(day(photos, studio), photos, studio.id, 'start', 780);
  assert.ok(atNow.kind === 'full');
  assert.equal(atNow.block.start, 780);
  for (const draft of [
    { ...photos, id: 'missing' },
    { ...photos, end: 795 },
    { ...photos, start: 794.5 },
  ]) {
    assert.deepEqual(destinations(input, draft), []);
  }
  assert.deepEqual(destinations(input, inbox, NaN), []);
  assert.deepEqual(destinations({ ...input, wake: 820 }, inbox), []);
});

test('an overlapping draft still needs a proposal even if its requested start fits exactly', () => {
  const source = withLock(photos, true);
  const input = day(item('Lunch', 750, 795), source, inbox, studio);
  const draft = { ...source, end: 855 };
  const moved = preview(input, draft, inbox.id);
  assert.ok(moved.kind === 'full');
  assert.deepEqual(moved.blocks, [input.blocks[0], draft, { ...inbox, start: 855, end: 885 }, studio]);
});
