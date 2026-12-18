/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeSpeed, hitTest } from './targets.ts';
import type { Destination } from '../domain/placement.ts';

test('hit areas stay at the original gap midpoint as preview rows swap', () => {
  const gap: Destination = { key: 'start', after: 'a', before: 'b', from: 840, to: 960, edge: 'start' };
  const boxes = new Map([
    ['a', { y: 120, height: 60 }],
    ['b', { y: 224, height: 60 }],
  ]);
  const target = hitTest([gap, { ...gap, key: 'end', edge: 'end' }], boxes, { y: 60, height: 60 }, 0, 400);
  assert.equal(target(90), undefined);
  assert.equal(target(201), 'start');
  boxes.set('b', { y: 284, height: 60 });
  assert.equal(target(202), 'end');
  assert.equal(target(190), 'start');
});

test('the vacated slot is available from both sides but dropping on the original row does nothing', () => {
  const gap: Destination = { key: 'start', after: null, before: null, from: 420, to: 1200, edge: 'start' };
  const target = hitTest([gap, { ...gap, key: 'end', edge: 'end' }], new Map(), { y: 88, height: 60 }, 44, 192);
  assert.equal(target(50), 'start');
  assert.equal(target(110), undefined);
  assert.equal(target(150), 'end');
});

test('edge scrolling accelerates in either direction and stops away from the edge', () => {
  assert.ok(edgeSpeed(0, 400) < edgeSpeed(30, 400));
  assert.equal(edgeSpeed(200, 400), 0);
  assert.ok(edgeSpeed(399, 400) > edgeSpeed(370, 400));
  assert.equal(edgeSpeed(20, 400), -edgeSpeed(380, 400));
});
