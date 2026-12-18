/// <reference types="node" />
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { serve } from '@hono/node-server';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import postgres from 'postgres';
import { mobilePlanner } from '../src/data/planner.ts';
import { chunk, plan, preferences } from '../src/domain/planner.ts';
import { plannerApi } from './api.ts';
import { testSessions } from './fixtures.ts';

test('an MCP agent plans tomorrow, respects mobile edits and stays within its account', async (t) => {
  const url = process.env.PLANNER_DATABASE_URL;
  if (!url) throw new Error('Use npm run test:db');
  const sql = postgres(url);
  const sessions = testSessions();
  // The resource URL depends on the port, so build the API once the server listens.
  let api: ReturnType<typeof plannerApi> | undefined;
  const server = serve({ fetch: (request) => api!.fetch(request), hostname: '127.0.0.1', port: 0 });
  t.after(async () => {
    server.close();
    await sql.end();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;
  api = plannerApi(sql, { ...sessions.auth, publicUrl: base });
  const endpoint = new URL('/mcp', base);
  const userId = 'user_mcp_alex';
  const token = sessions.oauth(userId, endpoint.href);
  const session = sessions.token(userId);
  const phone = mobilePlanner(base, { userId, getToken: async () => session }, { getItem: async () => null, setItem: async () => {} });

  assert.equal((await fetch(endpoint, { method: 'POST' })).status, 401);
  assert.equal(
    (await fetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + token, Origin: 'https://other.test' } })).status,
    403,
  );

  async function connect(bearer: string) {
    const client = new Client({ name: 'planner-test', version: '1' });
    t.after(() => client.close());
    const transport = new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { Authorization: 'Bearer ' + bearer } },
      async fetch(input, init) {
        const response = await fetch(input, init);
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
        return response;
      },
    });
    await client.connect(transport);
    return client;
  }
  await assert.rejects(connect(session), /invalid_token/);
  const agent = await connect(token);
  const sam = await connect(sessions.oauth('user_mcp_sam', endpoint.href));
  assert.deepEqual((await agent.listTools()).tools.map((tool) => tool.name).sort(), [
    'create_chunk',
    'edit_blocks',
    'get_day',
    'get_preferences',
    'list_chunks',
    'set_day',
    'update_day',
  ]);

  async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, JSON.stringify(result.content));
    return result.structuredContent;
  }
  async function rejects(name: string, args: Record<string, unknown>, reason: RegExp) {
    const result = await agent.callTool({ name, arguments: args });
    assert.equal(result.isError, true);
    assert.match(JSON.stringify(result.content), reason);
  }

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const date = tomorrow.toLocaleDateString('sv-SE');
  const empty = plan.parse(await call(agent, 'get_day', { date }));
  assert.deepEqual(empty, { date, revision: 0, ...preferences.parse(await call(agent, 'get_preferences')), blocks: [] });
  await rejects('get_day', { date: '2026-02-29' }, /date/);
  await rejects('set_day', { ...empty, account: 'user_mcp_sam' }, /account/);

  const lunch = chunk.parse(await call(agent, 'create_chunk', { title: 'Lunch', icon: 'bowl', duration: 30 }));
  assert.deepEqual(await call(agent, 'list_chunks'), { chunks: [lunch] });
  assert.deepEqual(await call(sam, 'list_chunks'), { chunks: [] });

  const meal = { id: 'a', title: lunch.title, icon: lunch.icon, start: 720, end: 750, done: false };
  const walk = { ...meal, id: 'b', title: 'Walk', icon: 'paw' as const, start: 750, end: 780 };
  await rejects('set_day', { ...empty, blocks: [meal, { ...walk, start: 745 }] }, /overlap/);
  assert.deepEqual(await phone.day(date), empty);
  const first = plan.parse(await call(agent, 'set_day', { ...empty, blocks: [meal, walk] }));
  assert.deepEqual(first, { ...empty, revision: 1, blocks: [meal, walk] });
  const read = await phone.day(date);
  assert.deepEqual(read, first);
  const edited = await phone.saveDay({ ...read, blocks: [{ ...meal, done: true }, walk] });
  await rejects('update_day', { date, revision: edited.revision, bed: 730 }, /within wake and bed/);
  await rejects('update_day', { date, revision: first.revision, blocks: [] }, /revision_conflict.*get_day/);
  await rejects('set_day', first, /revision_conflict.*get_day/);
  assert.deepEqual(await call(agent, 'get_day', { date }), edited);
  assert.deepEqual(await call(agent, 'update_day', { date, revision: edited.revision, wake: 480 }), { ...edited, wake: 480, revision: 3 });
  const reserved = { ...meal, id: 'break', start: 780, end: 795, timing: 'clear' };
  const fixed = { ...walk, timing: 'fixed' };
  const protectedDay = plan.parse(await call(agent, 'set_day', { ...edited, revision: 3, blocks: [fixed, reserved] }));
  await rejects('update_day', { date, revision: 4, blocks: [{ ...walk, start: 751 }, reserved] }, /fixed/);
  await rejects('set_day', { ...protectedDay, blocks: [fixed, { ...reserved, done: true }] }, /completed/);
  await call(agent, 'update_day', { date, revision: 4, blocks: [{ ...walk, done: true }, reserved] });
  assert.deepEqual((await phone.day(date)).blocks, [{ ...fixed, done: true }, reserved]);
  assert.deepEqual(await call(sam, 'get_day', { date }), empty);

  await t.test('only explicit replacement unlocks clear time and older agents cannot lose it by omission', async () => {
    const date = '2027-02-03';
    const id = reserved.id;
    await call(agent, 'set_day', { ...empty, date, blocks: [reserved] });
    await rejects('edit_blocks', { date, revision: 1, edits: [{ id, unlocked: true }] }, /unlocked/);
    const moved = { ...reserved, start: 760, unlocked: true };
    await call(agent, 'update_day', { date, revision: 1, blocks: [moved] });
    await rejects('edit_blocks', { date, revision: 2, edits: [{ id, done: true }] }, /clear/);
    await call(agent, 'edit_blocks', { date, revision: 2, edits: [{ id, end: 810 }] });
    assert.deepEqual((await phone.day(date)).blocks, [{ ...moved, end: 810 }]);
    await call(agent, 'set_day', { ...empty, date, revision: 3, blocks: [{ ...meal, id }] });
    assert.deepEqual((await phone.day(date)).blocks, [{ ...meal, id, timing: 'clear', unlocked: true }]);
    await call(agent, 'update_day', { date, revision: 4, blocks: [reserved] });
    assert.deepEqual((await phone.day(date)).blocks, [{ ...reserved, unlocked: true }]);
  });

  await t.test('edit_blocks changes only the named blocks in one save', async () => {
    const date = '2026-12-01';
    const gym = { ...meal, id: 'gym', title: 'Gym', start: 600, end: 660, timing: 'fixed' };
    const rest = { ...meal, id: 'rest', title: 'Rest', start: 900, end: 930, timing: 'clear' };
    // Stored out of time order, so this also proves that edits never reorder the list.
    const saved = plan.parse(await call(agent, 'set_day', { ...empty, date, blocks: [walk, rest, meal, gym] }));
    const edit = (edits: unknown, revision = 1) => ({ date, revision, edits });

    // Invalid alone, valid with the neighbour moved in the same save.
    await rejects('edit_blocks', edit([{ id: 'a', end: 765 }]), /overlap/);
    const longer = { ...saved, revision: 2, blocks: [{ ...walk, start: 765, end: 795 }, rest, { ...meal, end: 765 }, gym] };
    const both = [
      { id: 'a', end: 765 },
      { id: 'b', start: 765, end: 795 },
    ];
    assert.deepEqual(await call(agent, 'edit_blocks', edit(both)), longer);
    assert.deepEqual(await phone.day(date), longer);

    await rejects('edit_blocks', edit([{ id: 'a', title: 'Stale' }]), /revision_conflict.*get_day/);
    const invalid: [unknown, RegExp][] = [
      [[], /edits/],
      [[{ id: 'a' }], /Supply title/],
      [[{ title: 'No ID' }], /id/],
      [[{ id: 'a', done: 'yes' }], /done/],
      [[{ id: 'a', icon: 'nope' }], /icon/],
      [[{ id: 'gym', timing: 'flexible' }], /timing/],
      [[both[0], { id: 'a', done: true }], /once/],
      [
        [
          { id: 'a', done: true },
          { id: 'missing', done: true },
        ],
        /unknown_block.*missing/,
      ],
      [
        [
          { id: 'a', done: true },
          { id: 'b', end: 1441 },
        ],
        /within wake and bed/,
      ],
      [[{ id: 'gym', start: 615 }], /fixed/],
      [[{ id: 'rest', end: 945 }], /clear/],
      [[{ id: 'rest', done: true }], /clear/],
    ];
    for (const [edits, reason] of invalid) await rejects('edit_blocks', edit(edits, 2), reason);
    assert.deepEqual(await phone.day(date), longer);

    const other = await sam.callTool({ name: 'edit_blocks', arguments: edit([{ id: 'a', done: true }], 0) });
    assert.match(JSON.stringify(other.content), /unknown_block/);

    const details = [
      { id: 'gym', title: 'Swim', icon: 'run', end: 675, done: true },
      { id: 'rest', title: 'Nap' },
    ];
    const [moved, , lunch] = longer.blocks;
    const edited = { ...longer, revision: 3, blocks: [moved, { ...rest, title: 'Nap' }, lunch, { ...gym, ...details[0] }] };
    assert.deepEqual(await call(agent, 'edit_blocks', edit(details, 2)), edited);
    const undone = { ...edited, revision: 4, blocks: edited.blocks.map((b) => ({ ...b, done: false })) };
    assert.deepEqual(await call(agent, 'edit_blocks', edit([{ id: 'gym', done: false }], 3)), undone);
    assert.deepEqual(await phone.day(date), undone);
  });
});
