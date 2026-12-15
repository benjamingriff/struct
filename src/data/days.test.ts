/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDay, localPlanner } from './days.ts';
import { PlannerError, type Cache } from './planner.ts';
import { tick } from '../domain/day.ts';

test('local accounts reopen independent plans, seed only once and reject stale saves', async () => {
  const kv = new Map<string, string>();
  const cache: Cache = {
    async getItem(key) {
      return kv.get(key) ?? null;
    },
    async setItem(key, value) {
      kv.set(key, typeof value === 'string' ? value : value(kv.get(key) ?? null));
    },
  };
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
