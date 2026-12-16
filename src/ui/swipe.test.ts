/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimsSwipe, swipeStep } from './swipe.ts';

test('only a clear sideways move is claimed, leaving taps, scrolls and diagonals alone', () => {
  assert.equal(claimsSwipe(4, 1), false);
  assert.equal(claimsSwipe(-30, 4), true);
  assert.equal(claimsSwipe(30, 20), false);
  assert.equal(claimsSwipe(2, 40), false);
});

test('a swipe left goes to the next day and right to the previous, as the arrows do', () => {
  assert.equal(swipeStep(-80, 10, -0.1), 1);
  assert.equal(swipeStep(80, -10, 0.1), -1);
});

test('a short slow or drifting release stays on the day', () => {
  assert.equal(swipeStep(-50, 0, -0.1), 0);
  assert.equal(swipeStep(-120, 70, -1), 0);
  assert.equal(swipeStep(-40, 0, -0.5), 1);
  // A flick back the other way at the end does not count as a flick.
  assert.equal(swipeStep(-40, 0, 0.5), 0);
});
