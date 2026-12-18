/// <reference types="node" />
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';
import { serve } from '@hono/node-server';
import postgres from 'postgres';
import { mobilePlanner, PlannerError } from '../src/data/planner.ts';
import { plannerApi } from './api.ts';
import { testSessions } from './fixtures.ts';
import { plannerService } from './service.ts';

const url = process.env.PLANNER_DATABASE_URL;
if (!url) throw new Error('Use npm run test:db');
const sql = postgres(url);
const sessions = testSessions();
const api = plannerApi(sql, sessions.auth);
const date = '2026-12-02';

after(() => sql.end());

test('only valid Clerk sessions from this issuer can access plans', async () => {
  const user = 'user_test';
  for (const token of [
    '',
    'invalid',
    testSessions().token(user),
    sessions.token(user, { exp: 1 }),
    sessions.token(user, { iss: 'https://wrong.test' }),
    sessions.token(user, { azp: 'https://wrong.test' }),
    sessions.token(user, { sid: null }),
    sessions.token(user, {}, 'cl_B7d4PD222AAA'), // JWT template
    sessions.token(user, { sts: 'pending' }),
  ]) {
    const response = await api.request('/days/' + date, { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(response.status, 401);
  }
});

test('invalid JSON, invalid schedules and supplied ownership never change the saved plan', async () => {
  const headers = { Authorization: 'Bearer ' + sessions.token('user_invalid'), 'Content-Type': 'application/json' };
  const service = plannerService(sql, 'user_invalid');
  const empty = await service.day(date);
  const block = { id: 'a', title: 'Break', icon: 'pot', start: 500, end: 515, done: false };
  const day = { ...empty, blocks: [block] };
  for (const body of [
    '{',
    JSON.stringify({ ...day, account: 'user_sam' }),
    JSON.stringify({ ...day, blocks: [block, { ...block, id: 'b' }] }),
    JSON.stringify({ ...day, blocks: [{ ...block, done: undefined }] }),
  ]) {
    assert.equal((await api.request('/days', { method: 'PUT', headers, body })).status, 400);
  }
  assert.equal((await api.request('/days/2026-02-29', { headers })).status, 400);
  assert.deepEqual(await service.day(date), empty);
});

test('two mobile accounts save independently, reload offline and reject stale agent and mobile writes', async (t) => {
  const server = serve({ fetch: api.fetch, hostname: '127.0.0.1', port: 0 });
  t.after(() => {
    if (server.listening) server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;
  const data = new Map<string, string>();
  const client = (userId: string, token = sessions.token(userId)) =>
    mobilePlanner(
      base,
      { userId, getToken: async () => token },
      {
        getItem: async (key) => data.get(key) ?? null,
        async setItem(key, value) {
          data.set(key, typeof value === 'string' ? value : value(data.get(key) ?? null));
        },
      },
    );
  const alex = client('user_a');
  const sam = client('user_b');
  const agent = plannerService(sql, 'user_a');
  const lunch = { id: 'lunch', title: 'Lunch', icon: 'bowl', duration: 30 } as const;
  await alex.saveChunk(lunch);
  await sam.saveChunk({ ...lunch, title: 'Snack' });
  await alex.savePreferences({ wake: 480, bed: 1440 });
  assert.deepEqual(await sam.preferences(), { wake: 390, bed: 1350 });
  const empty = await alex.day(date);
  assert.deepEqual(empty, { date, wake: 480, bed: 1440, revision: 0, blocks: [] });
  const block = { id: 'meal', title: lunch.title, icon: lunch.icon, start: 720, end: 750, done: false };
  const first = await alex.saveDay({ ...empty, blocks: [block] });
  assert.equal(await sam.cachedDay(date), null);
  const other = await sam.saveDay({ ...(await sam.day(date)), blocks: [{ ...block, title: 'Snack' }] });
  await alex.deleteChunk(lunch.id);
  assert.deepEqual(await alex.chunks(), []);
  assert.equal((await sam.chunks())[0].title, 'Snack');
  assert.deepEqual(await agent.day(date), first);
  const manual = await alex.saveDay({ ...first, blocks: [{ ...block, done: true }] });
  assert.equal(await agent.saveDay(first), null);
  await assert.rejects(alex.saveDay(first), new PlannerError(409));
  await assert.rejects(client('user_a', sessions.token('user_b')).saveDay(first), new PlannerError(403));
  assert.deepEqual(await client('user_a').day(date), manual);
  assert.deepEqual(await client('user_b').day(date), other);
  assert.deepEqual((await alex.day('2026-12-03')).blocks, []);
  await t.test('legacy reads and saves hide the new field without relocking clear time in storage or cache', async () => {
    const date = '2026-12-04';
    const clear = { ...block, timing: 'clear' as const };
    const movable = { ...clear, unlocked: true as const };
    const saved = await alex.saveDay({ ...empty, date, blocks: [movable] });
    assert.deepEqual(saved.blocks, [movable]);
    const headers = { Authorization: 'Bearer ' + sessions.token('user_a'), 'Content-Type': 'application/json' };
    const legacy = { ...saved, blocks: [clear] };
    assert.deepEqual(await (await api.request('/days/' + date, { headers })).json(), legacy);
    const request = { method: 'PUT', headers, body: JSON.stringify({ ...legacy, wake: 500 }) };
    assert.deepEqual(await (await api.request('/days', request)).json(), { ...legacy, wake: 500, revision: 2 });
    assert.equal((await api.request('/days', request)).status, 409);
    const latest = { ...saved, wake: 500, revision: 2 };
    assert.deepEqual(await alex.day(date), latest);
    assert.deepEqual(await alex.cachedDay(date), latest);
    assert.deepEqual((await alex.saveDay({ ...latest, blocks: [clear] })).blocks, [clear]);
    assert.deepEqual((await agent.day(date)).blocks, [clear]);
    const reopened = await alex.saveDay({ ...latest, revision: 3, blocks: [movable] });
    const task = { ...block, timing: 'flexible' as const };
    const convert = { method: 'PUT', headers, body: JSON.stringify({ ...reopened, blocks: [task] }) };
    assert.deepEqual((await (await api.request('/days', convert)).json()).blocks, [task]);
    assert.deepEqual((await alex.day(date)).blocks, [task]);
  });
  server.close();
  await once(server, 'close');
  assert.deepEqual(await client('user_a').cachedDay(date), manual);
  assert.deepEqual(await client('user_b').cachedDay(date), other);
});
