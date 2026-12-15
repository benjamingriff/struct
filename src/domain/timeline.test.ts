/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDay, type Row } from './timeline.ts';
import { sampleDay } from './sample.ts';

const at = (hh: number, mm = 0) => hh * 60 + mm;
const date = new Date(2026, 11, 1);

// Compact picture of the rows, e.g. "block deep*", "gap 135", "now 900<960>1050".
function shape(rows: Row[]): string[] {
  return rows.map((r) => {
    switch (r.kind) {
      case 'block':
        return `block ${r.block.id}${r.current ? '*' : ''}`;
      case 'gap':
        return `gap ${r.to - r.from}`;
      case 'now':
        return `now ${r.since}<${r.at}>${r.until}`;
      default:
        return r.kind;
    }
  });
}

test('mid-lunch: past folds away, lunch is current with time left, free time runs to bed', () => {
  const now = at(12, 50);
  const view = buildDay(sampleDay(date), now);
  assert.deepEqual(
    view.earlier.map((b) => b.id),
    ['run', 'deep', 'admin'],
  );
  assert.deepEqual(shape(view.rows), [
    'block lunch*',
    'block inbox',
    'block photos',
    'block clear',
    'block call',
    'gap 135',
    'block walk',
    'gap 15',
    'block dinner',
    'gap 215',
    'bed',
  ]);
  const lunch = view.rows.find((r): r is Extract<Row, { kind: 'block' }> => r.kind === 'block' && r.current);
  assert.ok(lunch);
  assert.equal(lunch.left, 25);
  assert.ok(Math.abs(lunch.progress - 20 / 45) < 1e-9);
});

test('the first free interval becomes active exactly at wake-up', () => {
  const view = buildDay(sampleDay(date), at(6, 20));
  assert.equal(view.earlier.length, 0);
  assert.deepEqual(shape(view.rows).slice(0, 3), ['wake', 'gap 30', 'block run']);
  const [first] = buildDay(sampleDay(date), at(6, 30)).rows;
  assert.ok(first.kind === 'now' && first.progress === 0 && first.until === at(7));
});

test('in free time: progress runs from the end of the last block, including kept-clear time', () => {
  const view = buildDay(sampleDay(date), at(16, 0));
  const [first] = view.rows;
  assert.deepEqual(shape([first]), [`now ${at(15, 15)}<${at(16)}>${at(17, 30)}`]);
  assert.ok(first.kind === 'now' && Math.abs(first.progress - 45 / 135) < 1e-9);
  // Kept clear ended at 14:45 and is never in Earlier, but free time still starts after it.
  const plan = { ...sampleDay(date), blocks: sampleDay(date).blocks.filter((b) => b.id !== 'call') };
  assert.deepEqual(shape(buildDay(plan, at(15, 0)).rows.slice(0, 1)), [`now ${at(14, 45)}<${at(15)}>${at(17, 30)}`]);
});

test('after the last block: now row runs to bedtime; an empty day counts from wake-up', () => {
  assert.deepEqual(shape(buildDay(sampleDay(date), at(20, 0)).rows), [`now ${at(18, 55)}<${at(20)}>${at(22, 30)}`, 'bed']);
  assert.deepEqual(shape(buildDay({ ...sampleDay(date), blocks: [] }, at(8, 0)).rows), [`now ${at(6, 30)}<${at(8)}>${at(22, 30)}`, 'bed']);
});
