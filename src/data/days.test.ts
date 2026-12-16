/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDay, localPlanner, personalPlanner } from './days.ts';
import { PlannerError, type Cache } from './planner.ts';
import { tick } from '../domain/day.ts';
import { DEFAULT_BED, DEFAULT_WAKE } from '../domain/sample.ts';

// An in-memory stand-in for the SQLite key-value store. A throwing updater leaves the value unchanged.
function memory(kv = new Map<string, string>()): Cache {
  return {
    async getItem(key) {
      return kv.get(key) ?? null;
    },
    async setItem(key, value) {
      kv.set(key, typeof value === 'string' ? value : value(kv.get(key) ?? null));
    },
  };
}

test('local accounts reopen independent plans, seed only once and reject stale saves', async () => {
  const cache = memory();
  const ada = localPlanner('Ada', cache, new Date(2026, 11, 1));
  const today = await ada.day('2026-12-01');
  const saved = await ada.saveDay({ ...today, blocks: tick(today.blocks, 'lunch') });
  await assert.rejects(ada.saveDay(today), { status: 409 });
  const reopened = localPlanner('Ada', cache, new Date(2026, 11, 2));
  assert.deepEqual(await reopened.day(today.date), saved);
  assert.deepEqual((await reopened.day('2026-12-02')).blocks, []);
  assert.deepEqual((await localPlanner('Rory', cache).day(today.date)).blocks, []);
  const offline = {
    ...ada,
    async day() {
      throw new TypeError();
    },
    async cachedDay() {
      return saved;
    },
  };
  assert.deepEqual(await loadDay(offline, today.date), { day: saved, problem: 'Cached · Read only' });
  assert.equal(
    (
      await loadDay(
        {
          ...offline,
          async day() {
            throw new PlannerError(403);
          },
        },
        today.date,
      )
    ).day,
    null,
  );
});

const block = { id: 'b1', title: 'Write', icon: 'laptop', start: 540, end: 600, done: false } as const;

test('the personal planner starts empty, keeps saved bounds and lists only saved days', async () => {
  const kv = new Map<string, string>();
  const demo = localPlanner('Ada', memory(kv), new Date(2026, 11, 1));
  const demoDay = await demo.saveDay(await demo.day('2026-12-01'));
  const me = personalPlanner(memory(kv));
  assert.deepEqual(await me.saved(), { preferences: null, chunks: null, days: [] });
  const first = await me.day('2026-12-01');
  assert.deepEqual(first, { date: '2026-12-01', revision: 0, wake: DEFAULT_WAKE, bed: DEFAULT_BED, blocks: [] });
  const saved = await me.saveDay({ ...first, blocks: [block] });
  await assert.rejects(me.saveDay(first), { status: 409 });
  const bounds = await me.savePreferences({ wake: 420, bed: 1380 });
  const reopened = personalPlanner(memory(kv));
  assert.deepEqual(await reopened.day('2026-12-01'), saved);
  assert.deepEqual(await reopened.day('2026-12-02'), { date: '2026-12-02', revision: 0, ...bounds, blocks: [] });
  assert.deepEqual(await reopened.saved(), { preferences: bounds, chunks: null, days: [saved] });
  assert.deepEqual(await demo.day('2026-12-01'), demoDay);
});

test('the personal chunk library is editable and stays empty once cleared', async () => {
  const kv = new Map<string, string>();
  const me = personalPlanner(memory(kv));
  const starter = await me.chunks();
  assert.ok(starter.length > 0);
  const edited = { ...starter[0], title: 'Paperwork' };
  await me.saveChunk(edited);
  await me.saveChunk({ id: 'yoga', title: 'Yoga', icon: 'star', duration: 30 });
  const library = await personalPlanner(memory(kv)).chunks();
  assert.deepEqual(
    library.map((c) => c.id),
    [...starter.map((c) => c.id), 'yoga'].sort(),
  );
  assert.deepEqual(library[0], edited);
  for (const { id } of library) await me.deleteChunk(id);
  assert.deepEqual(await personalPlanner(memory(kv)).chunks(), []);
  assert.deepEqual((await me.saved()).chunks, []);
});
