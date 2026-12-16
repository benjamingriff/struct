/// <reference types="node" />
// OAuth on /mcp. Clerk's JWT access tokens are signed with the fixture key and verified offline.
// Clerk's Backend API verifies opaque tokens. The SDK binds fetch at import, so a stand-in for
// that API goes in first, and nothing here reaches the network.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import postgres from 'postgres';
import { testSessions } from './fixtures.ts';

const verified = new Map<string, Record<string, unknown>>();
const asked: string[] = [];
globalThis.fetch = async (input, init) => {
  const target = new URL(input instanceof Request ? input.url : input);
  assert.equal(target.origin, 'https://api.clerk.com');
  assert.match(target.pathname, /\/oauth_applications\/access_tokens\/verify$/);
  const token = (JSON.parse(String(init?.body)) as { access_token: string }).access_token;
  asked.push(token);
  if (token === 'oat_down') return Response.json({ errors: [{ code: 'internal', message: 'down' }] }, { status: 503 });
  if (token === 'oat_key') return Response.json({ errors: [{ code: 'unauthorized', message: 'bad key' }] }, { status: 401 });
  const found = verified.get(token);
  if (!found) return Response.json({ errors: [{ code: 'resource_not_found', message: 'not found' }] }, { status: 404 });
  const now = Date.now();
  return Response.json({
    object: 'clerk_idp_oauth_access_token',
    id: 'oat_id',
    client_id: 'client_local',
    type: 'oauth_token',
    subject: 'user_oauth',
    revoked: false,
    revocation_reason: null,
    expired: false,
    expiration: now + 60_000,
    created_at: now,
    updated_at: now,
    ...found,
  });
};
const { plannerApi } = await import('./api.ts');

const url = process.env.PLANNER_DATABASE_URL;
if (!url) throw new Error('Use npm run test:db');
const sql = postgres(url);
const sessions = testSessions();
const publicUrl = 'https://planner.example.com';
const resource = publicUrl + '/mcp';
const metadataUrl = publicUrl + '/.well-known/oauth-protected-resource/mcp';
const api = plannerApi(sql, { ...sessions.auth, publicUrl });
const user = 'user_oauth';

after(() => sql.end());

const listTools = (token?: string) =>
  api.request('/mcp', {
    method: 'POST',
    headers: {
      ...(token === undefined ? {} : { Authorization: 'Bearer ' + token }),
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });

test('connectors discover Clerk from the challenge and the metadata', async () => {
  for (const method of ['POST', 'GET']) {
    const response = await api.request('/mcp', { method });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('WWW-Authenticate'), `Bearer scope="profile", resource_metadata="${metadataUrl}"`);
  }
  const metadata = await api.request('/.well-known/oauth-protected-resource/mcp');
  assert.equal(metadata.status, 200);
  assert.deepEqual(await metadata.json(), {
    resource,
    authorization_servers: [sessions.auth.issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: ['profile'],
    resource_name: 'struct',
  });
  // Only /mcp challenges, and only when a public URL is configured.
  assert.equal((await api.request('/days/2026-12-01')).headers.get('WWW-Authenticate'), null);
  const off = plannerApi(sql, sessions.auth);
  assert.equal((await off.request('/.well-known/oauth-protected-resource/mcp')).status, 401);
  assert.equal((await off.request('/mcp', { method: 'POST' })).headers.get('WWW-Authenticate'), null);
  for (const bad of ['https://planner.example.com/api', 'http://planner.example.com', 'https://planner.example.com/?a=1', 'planner']) {
    assert.throws(() => plannerApi(sql, { ...sessions.auth, publicUrl: bad }));
  }
});

test('/mcp accepts only this instance’s OAuth tokens for exactly its URL, with the profile scope', async () => {
  const ok = await listTools(sessions.oauth(user, resource));
  assert.equal(ok.status, 200, await ok.clone().text());
  assert.ok(((await ok.json()) as { result: { tools: unknown[] } }).result.tools.length > 0);
  assert.equal((await listTools(sessions.oauth(user, [resource]))).status, 200);

  for (const token of [
    'invalid',
    sessions.token(user), // the app's session token
    sessions.token(user, { aud: resource }),
    sessions.token(user, {}, 'cl_B7d4PD222AAA'), // JWT template
    sessions.oauth(user, resource, {}, 'JWT'),
    sessions.oauth(user, undefined),
    sessions.oauth(user, publicUrl),
    sessions.oauth(user, resource + '/'),
    sessions.oauth(user, 'https://other.example.com/mcp'),
    sessions.oauth(user, ['https://other.example.com/mcp']),
    sessions.oauth(user, resource, { exp: 1 }),
    sessions.oauth(user, resource, { iss: 'https://other.test' }),
    testSessions().oauth(user, resource), // another instance's key
    sessions.oauth('org_oauth', resource),
    sessions.oauth('', resource),
    'mt_' + 'a'.repeat(32), // M2M
    'ak_' + 'a'.repeat(32), // API key
  ]) {
    const response = await listTools(token);
    assert.equal(response.status, 401, token);
    assert.equal(
      response.headers.get('WWW-Authenticate'),
      `Bearer error="invalid_token", scope="profile", resource_metadata="${metadataUrl}"`,
    );
  }

  for (const scope of ['email offline_access', '', 'profiles']) {
    const response = await listTools(sessions.oauth(user, resource, { scope }));
    assert.equal(response.status, 403);
    assert.equal(
      response.headers.get('WWW-Authenticate'),
      `Bearer error="insufficient_scope", scope="profile", resource_metadata="${metadataUrl}"`,
    );
  }
});

test('connector tokens never reach the mobile REST API', async () => {
  for (const path of ['/days/2026-12-01', '/preferences', '/chunks']) {
    const response = await api.request(path, { headers: { Authorization: 'Bearer ' + sessions.oauth(user, resource) } });
    assert.equal(response.status, 401);
  }
  assert.equal((await api.request('/preferences', { headers: { Authorization: 'Bearer ' + sessions.token(user) } })).status, 200);
});

test('opaque OAuth tokens are checked with Clerk for audience and scope', async () => {
  verified.set('oat_good', { aud: [resource], scopes: ['profile', 'offline_access'] });
  verified.set('oat_other', { aud: ['https://other.example.com/mcp'], scopes: ['profile'] });
  verified.set('oat_none', { scopes: ['profile'] });
  verified.set('oat_scope', { aud: [resource], scopes: ['email'] });
  assert.equal((await listTools('oat_good')).status, 200);
  for (const token of ['oat_other', 'oat_none', 'oat_revoked']) assert.equal((await listTools(token)).status, 401, token);
  assert.equal((await listTools('oat_scope')).status, 403);
  assert.deepEqual(asked, ['oat_good', 'oat_other', 'oat_none', 'oat_revoked', 'oat_scope']);
  // REST refuses opaque tokens without asking Clerk.
  assert.equal((await api.request('/chunks', { headers: { Authorization: 'Bearer oat_good' } })).status, 401);
  assert.equal(asked.length, 5);
  // An outage or a bad secret key is a server error, not a refused token.
  for (const token of ['oat_down', 'oat_key']) {
    const response = await listTools(token);
    assert.equal(response.status, 500, token);
    assert.equal(response.headers.get('WWW-Authenticate'), null);
  }
});
