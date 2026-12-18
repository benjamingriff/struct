/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSpan, formatPaddedClock, setSpan, spanValue, spokenDuration } from './time.ts';

test('settings show zero-padded clocks, including a 24:00 bedtime', () => {
  assert.deepEqual([390, 1350, 1440].map(formatPaddedClock), ['06:30', '22:30', '24:00']);
});

test('a new start keeps the duration, while a new end or duration keeps the start', () => {
  const lunch = { start: 750, end: 795 };
  assert.deepEqual(setSpan(lunch, 'start', 767), { start: 767, end: 812 });
  assert.deepEqual(setSpan(lunch, 'end', 803), { start: 750, end: 803 });
  assert.equal(spanValue(setSpan(lunch, 'end', 803), 'duration'), 53);
  assert.deepEqual(setSpan(lunch, 'duration', 97), { start: 750, end: 847 });
  assert.equal(spanValue(setSpan(lunch, 'duration', 97), 'end'), 847);
  // A whole day ends at 24:00, the only time an end may take.
  assert.deepEqual(setSpan({ start: 0, end: 30 }, 'duration', 1440), { start: 0, end: 1440 });
  assert.deepEqual(setSpan({ start: 1380, end: 1400 }, 'end', 1440), { start: 1380, end: 1440 });
});

test('opening a field brings only a value its wheel cannot show into range', () => {
  // 23:30 for 2h, then the End wheel opens: 25:30 becomes 24:00.
  assert.deepEqual(fitSpan({ start: 1410, end: 1530 }, 'end'), { start: 1410, end: 1440 });
  // An end before the start, then the Duration wheel opens: zero, still invalid until changed.
  assert.deepEqual(fitSpan({ start: 600, end: 540 }, 'duration'), { start: 600, end: 600 });
  // An earlier start that keeps a negative duration can leave the end below zero.
  assert.deepEqual(fitSpan({ start: 30, end: -30 }, 'end'), { start: 30, end: 0 });
  // In range already: unchanged.
  assert.deepEqual(fitSpan({ start: 750, end: 1440 }, 'end'), { start: 750, end: 1440 });
  assert.deepEqual(fitSpan({ start: 750, end: 1470 }, 'duration'), { start: 750, end: 1470 });
  assert.deepEqual(fitSpan({ start: 600, end: 540 }, 'start'), { start: 600, end: 540 });
});

test('VoiceOver hears durations in words, never "45m"', () => {
  assert.deepEqual([1, 45, 60, 135, 61].map(spokenDuration), ['1 minute', '45 minutes', '1 hour', '2 hours 15 minutes', '1 hour 1 minute']);
});
