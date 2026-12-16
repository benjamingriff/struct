/// <reference types="node" />
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';
import { serve } from '@hono/node-server';
import postgres from 'postgres';
import { mobilePlanner, PlannerError } from '../src/data/planner.ts';
import type { LocalImport } from '../src/domain/transfer.ts';
import { plannerApi } from './api.ts';
import { testSessions } from './fixtures.ts';
import { plannerService } from './service.ts';

const url = process.env.PLANNER_DATABASE_URL;
if (!url) throw new Error('Use npm run test:db');
const sql = postgres(url);
after(() => sql.end());

const block = { id: 'b1', title: 'Write', icon: 'laptop', start: 540, end: 600, done: false } as const;
const device: LocalImport = {
  preferences: { wake: 360, bed: 1320 },
  chunks: [
    { id: 'lunch', title: 'Device lunch', icon: 'bowl', duration: 20 },
    { id: 'yoga', title: 'Yoga', icon: 'star', duration: 30 },
  ],
  days: [
    { date: '2026-12-20', revision: 3, wake: 360, bed: 1320, blocks: [{ ...block, done: true }] },
    { date: '2026-12-21', revision: 2, wake: 360, bed: 1320, blocks: [block] },
  ],
};

async function snapshot(account: ReturnType<typeof plannerService>) {
  const days = await Promise.all(device.days.map((d) => account.day(d.date)));
  return { preferences: await account.preferences(), chunks: await account.chunks(), days };
}

test('copying fills only gaps in one account, never overwrites and is safe to retry', async () => {
  const account = plannerService(sql, 'user_copy');
  const other = plannerService(sql, 'user_copy_other');
  await account.savePreferences({ wake: 390, bed: 1350 });
  await account.saveChunk({ id: 'lunch', title: 'Lunch', icon: 'bowl', duration: 45 });
  await account.saveDay({ ...(await account.day('2026-12-20')), blocks: [{ ...block, title: 'Account plan' }] });
  const before = await snapshot(account);
  const otherBefore = await snapshot(other);

  const first = await account.importLocal(device);
  assert.deepEqual(first, {
    preferences: 'skipped',
    chunks: { copied: ['yoga'], skipped: ['lunch'] },
    days: { copied: ['2026-12-21'], skipped: ['2026-12-20'] },
  });
  const copied = await snapshot(account);
  assert.deepEqual(copied.preferences, before.preferences);
  assert.deepEqual(copied.chunks, [...before.chunks, device.chunks[1]]);
  assert.deepEqual(copied.days, [before.days[0], { ...device.days[1], revision: 1 }]);

  const retry = await account.importLocal(device);
  assert.deepEqual(retry, {
    preferences: 'skipped',
    chunks: { copied: [], skipped: ['lunch', 'yoga'] },
    days: { copied: [], skipped: ['2026-12-20', '2026-12-21'] },
  });
  assert.deepEqual(await snapshot(account), copied);
  assert.deepEqual(await snapshot(other), otherBefore);
  assert.deepEqual(await account.importLocal({ preferences: null, chunks: [], days: [] }), {
    preferences: 'none',
    chunks: { copied: [], skipped: [] },
    days: { copied: [], skipped: [] },
  });
});

test('concurrent copies and a first save write each key exactly once', async () => {
  const account = plannerService(sql, 'user_copy_race');
  const [save, ...imports] = await Promise.all([
    account.saveDay({ ...device.days[1], revision: 0, blocks: [] }),
    account.importLocal(device),
    account.importLocal({ ...device, chunks: [...device.chunks].reverse(), days: [...device.days].reverse() }),
  ]);
  assert.equal(imports.filter((r) => r.preferences === 'copied').length, 1);
  for (const id of ['lunch', 'yoga']) assert.equal(imports.filter((r) => r.chunks.copied.includes(id)).length, 1);
  assert.equal(imports.filter((r) => r.days.copied.includes('2026-12-20')).length, 1);
  const writers = imports.filter((r) => r.days.copied.includes('2026-12-21')).length + (save ? 1 : 0);
  assert.equal(writers, 1);
  const saved = await account.day('2026-12-21');
  assert.equal(saved.revision, 1);
  assert.deepEqual(saved.blocks, save ? [] : device.days[1].blocks);
  assert.deepEqual(await account.preferences(), device.preferences);
});

test('the API copies only into the verified account and rejects invalid or mismatched requests', async (t) => {
  const sessions = testSessions();
  const server = serve({ fetch: plannerApi(sql, sessions.auth).fetch, hostname: '127.0.0.1', port: 0 });
  t.after(() => {
    if (server.listening) server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;
  const cache = { getItem: async () => null, setItem: async () => {} };
  const client = (userId: string, token = sessions.token(userId)) => mobilePlanner(base, { userId, getToken: async () => token }, cache);
  const mine = plannerService(sql, 'user_copy_api');
  const theirs = plannerService(sql, 'user_copy_api_other');
  const empty = await snapshot(mine);

  await assert.rejects(client('user_copy_api', sessions.token('user_copy_api_other')).importLocal(device), new PlannerError(403));
  const headers = { Authorization: 'Bearer ' + sessions.token('user_copy_api'), 'Content-Type': 'application/json' };
  for (const body of [
    '{',
    JSON.stringify({ ...device, account: 'user_copy_api_other' }),
    JSON.stringify({ ...device, chunks: [device.chunks[0], device.chunks[0]] }),
    JSON.stringify({ ...device, days: [device.days[0], { ...device.days[0], blocks: [] }] }),
    JSON.stringify({ ...device, days: [{ ...device.days[0], blocks: [block, { ...block, id: 'b2' }] }] }),
    JSON.stringify({ preferences: null, chunks: [] }),
  ]) {
    assert.equal((await fetch(base + '/import', { method: 'POST', headers, body })).status, 400);
  }
  assert.deepEqual(await snapshot(mine), empty);
  assert.deepEqual(await snapshot(theirs), empty);

  const result = await client('user_copy_api').importLocal(device);
  assert.equal(result.days.copied.length, 2);
  assert.deepEqual(await snapshot(theirs), empty);
});
