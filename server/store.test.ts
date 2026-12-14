/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import postgres from 'postgres';
import { plannerStore } from './store.ts';

const url = process.env.PLANNER_DATABASE_URL;
if (!url) throw new Error('Use npm run test:db');
const sql = postgres(url);
after(() => sql.end());

test('templates and defaults change independently of saved days and other accounts', async () => {
  const alex = plannerStore(sql, 'user_alex');
  const sam = plannerStore(sql, 'user_sam');
  const day = await alex.day('2026-12-01');
  assert.ok(day);
  assert.deepEqual(
    day.blocks.map((b) => [b.id, b.done]),
    [
      ['run', true],
      ['lunch-1', false],
    ],
  );
  const [lunch] = await alex.chunks();
  await alex.saveChunk({ ...lunch, title: 'Quick lunch', duration: 15 });
  assert.equal((await alex.chunks())[0].duration, 15);
  await alex.deleteChunk(lunch.id);
  await alex.savePreferences({ wake: 500, bed: 1230 });
  assert.deepEqual(await alex.chunks(), []);
  assert.deepEqual(await alex.preferences(), { wake: 500, bed: 1230 });
  assert.deepEqual(await alex.day(day.date), day);
  assert.equal(await alex.day('2026-12-02'), undefined);
  assert.deepEqual(await sam.preferences(), { wake: 480, bed: 1380 });
  assert.equal((await sam.chunks())[0].duration, 30);
  assert.equal((await sam.day(day.date))?.blocks[0].title, 'Lunch break');
});

test('only one writer wins each revision, including concurrent creation', async () => {
  const store = plannerStore(sql, 'user_race');
  const day = { date: '2026-03-29', wake: 0, bed: 1440, revision: 0, blocks: [] };
  assert.equal(await store.saveDay({ ...day, revision: 1 }), null);
  for (const revision of [0, 1]) {
    const writes = await Promise.all([450, 480].map((wake) => store.saveDay({ ...day, wake, revision })));
    assert.equal(writes.filter(Boolean).length, 1);
    const winner = writes.find(Boolean);
    assert.equal(winner?.revision, revision + 1);
    assert.deepEqual(await store.day(day.date), winner);
  }
});
