/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDay, moveLater, type Row } from './timeline.ts';
import { sampleDay } from './sample.ts';

const at = (hh: number, mm = 0) => hh * 60 + mm;
const date = new Date(2026, 11, 1);

// Compact picture of the rows, e.g. "label 8:00*", "block deep*", "gap 135", "now 770>1050".
function shape(rows: Row[]): string[] {
  return rows.map((r) => {
    switch (r.kind) {
      case 'label':
        return `label ${r.at}${r.current ? '*' : ''}`;
      case 'block':
        return `block ${r.block.id}${r.current ? '*' : ''}`;
      case 'gap':
        return `gap ${r.to - r.from}${r.fill ? ' fill' : ''}`;
      case 'now':
        return `now ${r.at}>${r.until}`;
      default:
        return r.kind;
    }
  });
}

test('mid-lunch: past folds away, lunch is current, evening gap fills', () => {
  const now = at(12, 50);
  const view = buildDay(sampleDay(date, now), now);
  assert.deepEqual(
    view.earlier.map((b) => b.id),
    ['run', 'deep', 'admin'],
  );
  assert.deepEqual(shape(view.rows), [
    `label ${at(12, 30)}*`,
    'block lunch*',
    `label ${at(13, 15)}`,
    'gap 255',
    `label ${at(17, 30)}`,
    'block walk',
    `label ${at(18)}`,
    'gap 15',
    `label ${at(18, 15)}`,
    'block dinner',
    `label ${at(18, 55)}`,
    'gap 215 fill',
    'bed',
  ]);
  const lunch = view.rows.find((r): r is Extract<Row, { kind: 'block' }> => r.kind === 'block' && r.current);
  assert.ok(lunch);
  assert.equal(lunch.left, 25);
  assert.ok(Math.abs(lunch.progress - 20 / 45) < 1e-9);
});

test('before wake-up: wake marker first, back-to-back blocks share one label', () => {
  const now = at(6, 20);
  const view = buildDay(sampleDay(date, now), now);
  assert.equal(view.earlier.length, 0);
  const s = shape(view.rows);
  assert.deepEqual(s.slice(0, 3), ['wake', 'gap 30', `label ${at(7)}`]);
  // Deep work ends at 10:00 and Admin starts there: one "10:00" label between them.
  const i = s.indexOf('block deep');
  assert.deepEqual(s.slice(i, i + 3), ['block deep', `label ${at(10)}`, 'block admin']);
});

test('in free time: a now row replaces the gap, ending at the next block', () => {
  const now = at(14, 0);
  const view = buildDay(sampleDay(date, now), now);
  assert.deepEqual(shape(view.rows).slice(0, 2), [`now ${at(14)}>${at(17, 30)}`, `label ${at(17, 30)}`]);
});

test('after the last block: now row then a spacer to push bedtime down', () => {
  const now = at(20, 0);
  const view = buildDay(sampleDay(date, now), now);
  assert.deepEqual(shape(view.rows), [`now ${at(20)}>${at(22, 30)}`, 'spacer', 'bed']);
});

test('moveLater puts a missed block in the first gap that fits', () => {
  const now = at(10, 40);
  const plan = sampleDay(date, now);
  const blocks = moveLater(plan, 'admin', now);
  const admin = blocks?.find((b) => b.id === 'admin');
  assert.deepEqual(admin && [admin.start, admin.end, admin.done], [at(10, 40), at(11, 10), false]);
});

test('moveLater skips gaps that are too short and gives up past bedtime', () => {
  const plan = sampleDay(date, at(13, 0));
  // At 18:05 the 15 minute gap before dinner is too short for a 30 minute block.
  const moved = moveLater(plan, 'admin', at(18, 5));
  assert.equal(moved?.find((b) => b.id === 'admin')?.start, at(18, 55));
  assert.equal(moveLater(plan, 'admin', at(22, 10)), null);
});
