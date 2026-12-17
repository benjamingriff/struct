/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personalPlanner, type SavedPersonal } from './days.ts';
import type { Cache } from './planner.ts';
import { importable, prepareCopy, sendCopy } from './transfer.ts';
import type { ImportResult, LocalImport } from '../domain/transfer.ts';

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

test('a preview never reads days before today, so a damaged old day cannot block it', async () => {
  const kv = new Map<string, string>();
  const reads: string[] = [];
  const store: Cache = {
    async getItem(key) {
      reads.push(key);
      return kv.get(key) ?? null;
    },
    async setItem(key, value) {
      kv.set(key, typeof value === 'string' ? value : value(kv.get(key) ?? null));
    },
  };
  const me = personalPlanner(store);
  for (const date of ['2025-12-31', '2026-12-15', '2026-12-16', '2027-01-01']) {
    await me.saveDay({ ...(await me.day(date)), blocks: [block] });
  }
  const dayKey = (date: string) => JSON.stringify(['personal', 'day', date]);
  const expected = importable(await me.saved(), '2026-12-16');
  assert.equal(expected.days.length, 2);

  kv.set(dayKey('2025-12-31'), '{damaged');
  reads.length = 0;
  const { copy } = await prepareCopy(me, 'user_a', '2026-12-16');
  assert.deepEqual(copy, expected);
  assert.deepEqual(
    reads.filter((key) => key.startsWith('["personal","day",')),
    [dayKey('2026-12-16'), dayKey('2027-01-01')],
  );
  // A day that would be copied still has to be valid, and an unfiltered read still covers every day.
  await assert.rejects(me.saved(), SyntaxError);
  kv.set(dayKey('2027-01-01'), '{damaged');
  await assert.rejects(prepareCopy(me, 'user_a', '2026-12-16'), SyntaxError);
});

test('a previewed copy is sent unchanged, only to the account and date it was previewed for', async () => {
  const saved: SavedPersonal = {
    preferences: { wake: 420, bed: 1380 },
    chunks: [{ id: 'yoga', title: 'Yoga', icon: 'star', duration: 30 }],
    days: [{ date: '2026-12-16', revision: 2, wake: 420, bed: 1380, blocks: [block] }],
  };
  let reads = 0;
  const prepared = await prepareCopy({ saved: async () => (reads++, saved) }, 'user_a', '2026-12-16');
  const sent: LocalImport[] = [];
  const result: ImportResult = {
    preferences: 'copied',
    chunks: { copied: ['yoga'], skipped: [] },
    days: { copied: [], skipped: ['2026-12-16'] },
  };
  const remote = {
    async importLocal(value: LocalImport) {
      sent.push(value);
      return result;
    },
  };
  assert.equal(await sendCopy(remote, prepared, { userId: 'user_b', today: '2026-12-16' }), null);
  assert.equal(await sendCopy(remote, prepared, { userId: 'user_a', today: '2026-12-17' }), null);
  assert.equal(sent.length, 0);
  assert.equal(await sendCopy(remote, prepared, { userId: 'user_a', today: '2026-12-16' }), result);
  assert.equal(reads, 1);
  assert.equal(sent[0], prepared.copy);
  assert.deepEqual(prepared.copy, importable(saved, '2026-12-16'));
});
