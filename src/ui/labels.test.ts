/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockLabel, freeLabel } from './labels.ts';

const lunch = { id: 'l', title: 'Lunch', start: 750, end: 795, icon: 'bowl' as const, done: false, timing: 'flexible' as const };

test('a row says its title, time and state, in words', () => {
  assert.equal(blockLabel(lunch, { left: 25 }), 'Lunch, 12:30 to 13:15, now, 25 minutes left');
  assert.equal(blockLabel({ ...lunch, done: true, timing: 'fixed' }), 'Lunch, 12:30 to 13:15, done, fixed start');
  assert.equal(blockLabel({ ...lunch, timing: 'clear' }, { was: '12:00' }), 'Kept clear, 12:30 to 13:15, locked, was 12:00');
  assert.equal(freeLabel(870, 900, false), '30 minutes free, 14:30 to 15:00, add block');
  assert.equal(freeLabel(770, 810, true), 'Now 12:50, free until 13:30');
});
