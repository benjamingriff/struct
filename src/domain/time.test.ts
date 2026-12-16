/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPaddedClock, parseClock } from './time.ts';

test('typed times accept 24-hour forms with or without a colon and reject anything else', () => {
  assert.deepEqual(['630', '0630', '6:30', ' 06:30 ', '23:59', '0:00'].map(parseClock), [390, 390, 390, 390, 1439, 0]);
  for (const bad of ['24:00', '6:60', '6.30', '', '12345', 'noon']) assert.ok(Number.isNaN(parseClock(bad)), bad);
  assert.deepEqual([390, 1350].map(formatPaddedClock), ['06:30', '22:30']);
});
