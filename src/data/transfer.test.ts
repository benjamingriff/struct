/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personalPlanner } from './days.ts';
import type { Cache } from './planner.ts';
import { importable } from './transfer.ts';

const block = { id: 'b1', title: 'Write', icon: 'laptop', start: 540, end: 600, done: false } as const;

test('a copy holds saved preferences, the saved library, today and later days as new days, and leaves the device alone', async () => {
  const kv = new Map<string, string>();
  const store: Cache = {
    getItem: async (key) => kv.get(key) ?? null,
    async setItem(key, value) {
      kv.set(key, typeof value === 'string' ? value : value(kv.get(key) ?? null));
    },
  };
  const me = personalPlanner(store);
  assert.deepEqual(importable(await me.saved(), '2026-12-16'), { preferences: null, chunks: [], days: [] });

  const bounds = await me.savePreferences({ wake: 420, bed: 1380 });
  await me.saveChunk({ id: 'yoga', title: 'Yoga', icon: 'star', duration: 30 });
  for (const date of ['2026-12-15', '2026-12-16', '2026-12-17']) {
    const day = await me.saveDay({ ...(await me.day(date)), blocks: [block] });
    await me.saveDay({ ...day, blocks: [{ ...block, done: true }] });
  }
  const before = new Map(kv);
  const copy = importable(await me.saved(), '2026-12-16');
  assert.deepEqual(copy.preferences, bounds);
  assert.deepEqual(copy.chunks, await me.chunks());
  assert.deepEqual(
    copy.days.map((d) => [d.date, d.revision, d.blocks[0].done]),
    [
      ['2026-12-16', 0, true],
      ['2026-12-17', 0, true],
    ],
  );
  assert.deepEqual(kv, before);
  assert.throws(() => importable({ preferences: null, chunks: null, days: [] }, '16/12/2026'));
});
