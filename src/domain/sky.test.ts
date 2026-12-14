/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorAtY, contrast, isDark, skyAt, skyGradient, skyText } from './sky.ts';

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

test('opening Earlier shifts existing stops by the inserted heights and gaps', () => {
  const earlier = { key: 'earlier', at: 420 };
  const run = { key: 'run', at: 442 };
  const lunch = { key: 'lunch', at: 750 };
  const heights = new Map([
    ['earlier', 46],
    ['run', 40],
    ['lunch', 15],
  ]);
  const layout = { top: 102, gap: 3, height: 852, fallback: 770 };
  const closed = skyGradient([earlier, lunch], heights, layout);
  const open = skyGradient([earlier, run, lunch], heights, layout);
  assert.equal(closed.locations[2], 158.5 / 852);
  assert.deepEqual(open.locations, [0, 125 / 852, 171 / 852, 201.5 / 852, 1]);
  assert.equal(open.colors[2], skyAt(run.at));
});

test('the gradient clips to interpolated viewport edges and handles unmeasured rows', () => {
  const items = [
    { key: 'a', at: 380 },
    { key: 'b', at: 500 },
  ];
  const layout = { top: -30, gap: 20, height: 20, fallback: 420 };
  const visible = skyGradient(
    items,
    new Map([
      ['a', 20],
      ['b', 20],
    ]),
    layout,
  );
  assert.deepEqual(visible.locations, [0, 1]);
  assert.deepEqual(visible.colors, [colorAtY(visible.stops, 0), skyAt(500)]);
  const empty = skyGradient(items, new Map(), { ...layout, height: 0 });
  assert.deepEqual(empty.colors, [skyAt(420), skyAt(420)]);
  assert.deepEqual(empty.locations, [0, 1]);
});

test('muted labels keep at least 4.5:1 contrast through dawn and dusk', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  for (let minute = 0; minute < 1440; minute++) {
    const sky = skyAt(minute);
    assert.ok(contrast(sky, skyText(sky, '#6B6773', '#C9C2EA')) >= 4.5);
  }
});
