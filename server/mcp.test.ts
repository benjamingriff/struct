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
});
