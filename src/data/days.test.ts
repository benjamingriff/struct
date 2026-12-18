/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDay, personalPlanner } from './days.ts';
import { PlannerError, type Cache } from './planner.ts';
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

const block = { id: 'b1', title: 'Write', icon: 'laptop', start: 540, end: 600, done: false } as const;

test('loadDay falls back to a cached day read-only and asks to sign in again on 401 or 403', async () => {
  const me = personalPlanner(memory());
  const today = await me.day('2026-12-01');
  const saved = await me.saveDay({ ...today, blocks: [block] });
  const offline = {
    ...me,
    async day(): Promise<never> {
      throw new TypeError();
    },
    async cachedDay() {
      return saved;
    },
  };
  assert.deepEqual(await loadDay(offline, today.date), { day: saved, problem: 'Cached · Read only' });
  const signedOut = {
    ...offline,
    async day(): Promise<never> {
      throw new PlannerError(403);
    },
  };
  assert.deepEqual(await loadDay(signedOut, today.date), { day: null, problem: 'Sign in again' });
});

test('the personal planner starts empty, keeps saved bounds and lists only saved days', async () => {
  // A day left by the retired Ada demo stays untouched and is never read.
  const demoKey = JSON.stringify(['local', 'Ada', '2026-12-01']);
  const kv = new Map([[demoKey, '{"demo":true}']]);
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
  assert.equal(kv.get(demoKey), '{"demo":true}');
});

test('personal days and copies retain the lock separately from clear time', async () => {
  const store = memory();
  const me = personalPlanner(store);
  const clear = { ...block, timing: 'clear' as const };
  const saved = await me.saveDay({ ...(await me.day('2026-12-01')), blocks: [clear] });
  const unlocked = { ...clear, unlocked: true as const };
  await me.saveDay({ ...saved, blocks: [unlocked] });
  const reopened = personalPlanner(store);
  assert.deepEqual((await reopened.day(saved.date)).blocks, [unlocked]);
  assert.deepEqual((await reopened.saved()).days[0].blocks, [unlocked]);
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
