/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorAtY, isDark, skyAt } from './sky.ts';

test('sky is dark at both ends of the day and light at midday', () => {
  assert.equal(isDark(skyAt(6 * 60)), true);
  assert.equal(isDark(skyAt(12 * 60)), false);
  assert.equal(isDark(skyAt(22 * 60 + 30)), true);
  // The two darks are different colours.
  assert.notEqual(skyAt(6 * 60), skyAt(23 * 60));
});

test('colorAtY interpolates between stops and clamps at the ends', () => {
  const stops = [
    { y: 0, color: '#000000' },
    { y: 100, color: '#ffffff' },
  ];
  assert.equal(colorAtY(stops, -10), '#000000');
  assert.equal(colorAtY(stops, 50), '#808080');
  assert.equal(colorAtY(stops, 500), '#ffffff');
});
