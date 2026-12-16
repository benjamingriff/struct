/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mobilePlanner } from '../data/planner.ts';
import { accountToken, authConfig, connectApple, forgetAccount, plannerConnection, toAccountError, type Account } from './account.ts';

const key = 'pk_test_Y2xlcmsuZXhhbXBsZS5jb20k';

test('a build without both a valid API URL and Clerk key stays local', () => {
  assert.equal(authConfig({}), null);
  assert.equal(authConfig({ apiUrl: 'https://api.example.com' }), null);
  assert.equal(authConfig({ publishableKey: key }), null);
  assert.equal(authConfig({ apiUrl: 'ftp://api.example.com', publishableKey: key }), null);
  assert.equal(authConfig({ apiUrl: 'https://api.example.com?x=1', publishableKey: key }), null);
  assert.equal(authConfig({ apiUrl: 'https://api.example.com', publishableKey: 'sk_test_secret' }), null);
  assert.deepEqual(authConfig({ apiUrl: ' https://api.example.com/ ', publishableKey: key }), {
    apiUrl: 'https://api.example.com',
    publishableKey: key,
  });
});

test('an injected connection wins and only a signed-in account connects the planner', () => {
  const getToken = async () => 'token';
  const mine = { baseUrl: 'https://api.example.com', userId: 'user_a', getToken };
  const injected = { baseUrl: 'http://127.0.0.1:8787', userId: 'user_alex', getToken };
  const signedIn: Account = {
    status: 'signedIn',
    user: { id: 'user_a', name: null, email: null },
    connection: mine,
    pending: null,
    error: null,
    signOut: async () => {},
  };
  assert.equal(plannerConnection(signedIn, injected), injected);
  assert.equal(plannerConnection(signedIn), mine);
  assert.equal(plannerConnection({ status: 'signedOut', pending: null, error: null, connect: async () => {} }), undefined);
  assert.equal(plannerConnection({ status: 'loading' }), undefined);
  assert.equal(plannerConnection({ status: 'unavailable' }), undefined);
});

test("a bound token callback refreshes from the live session and never returns another account's token", async () => {
  let session: { user: { id: string }; getToken: () => Promise<string | null> } | null = {
    user: { id: 'user_a' },
    getToken: async () => 'a1',
  };
  const getToken = accountToken(() => session, 'user_a');
  assert.equal(await getToken(), 'a1');
  session = { user: { id: 'user_a' }, getToken: async () => 'a2' };
  assert.equal(await getToken(), 'a2');
  session = { user: { id: 'user_b' }, getToken: async () => 'b1' };
  assert.equal(await getToken(), null);
  session = null;
  assert.equal(await getToken(), null);
  // The account changes while a token is being fetched.
  session = {
    user: { id: 'user_a' },
    getToken: async () => {
      session = { user: { id: 'user_b' }, getToken: async () => 'b2' };
      return 'a3';
    },
  };
  assert.equal(await getToken(), null);
});

test('Apple connect activates a new session, ignores a closed browser and reports missing fields', async () => {
  const activated: string[] = [];
  const setActive = async ({ session }: { session: string }) => void activated.push(session);
  const started: string[] = [];
  await connectApple(
    async ({ strategy }) => (started.push(strategy), { createdSessionId: 'sess_1', authSessionResult: { type: 'success' }, setActive }),
  );
  assert.deepEqual([started, activated], [['oauth_apple'], ['sess_1']]);
  const unfinished = { status: 'missing_requirements', missingFields: ['username'] };
  await connectApple(async () => ({ createdSessionId: null, authSessionResult: { type: 'cancel' }, setActive, signUp: unfinished }));
  assert.deepEqual(activated, ['sess_1']);
  const missing = await connectApple(async () => ({
    createdSessionId: null,
    authSessionResult: { type: 'success' },
    setActive,
    signUp: { status: 'missing_requirements', missingFields: ['username'] },
  })).catch((e: unknown) => e);
  assert.deepEqual(toAccountError(missing), { code: 'missing_requirements', fields: ['username'] });
  const boom = new Error('network');
  assert.deepEqual(toAccountError(boom), { code: 'failed', cause: boom });
});

test("forgetting an account removes only that account's cached days on that server", async () => {
  const kept = [JSON.stringify(['local', 'Ada', '2026-12-01']), JSON.stringify(['personal', 'day', '2026-12-01'])];
  const kv = new Map<string, string>(kept.map((k) => [k, '{}']));
  const cache = {
    async getItem(k: string) {
      return kv.get(k) ?? null;
    },
    async setItem(k: string, value: string | ((prev: string | null) => string)) {
      kv.set(k, typeof value === 'string' ? value : value(kv.get(k) ?? null));
    },
    async getAllKeys() {
      return [...kv.keys(), 'not json'];
    },
    async multiRemove(keys: string[]) {
      keys.forEach((k) => kv.delete(k));
    },
  };
  const day = { date: '2026-12-01', revision: 1, wake: 420, bed: 1380, blocks: [] };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(day));
  try {
    for (const [server, userId] of [
      ['https://api.example.com', 'user_a'],
      ['https://api.example.com', 'user_b'],
      ['http://127.0.0.1:8787', 'user_a'],
    ])
      await mobilePlanner(server, { userId, getToken: async () => 'token' }, cache).day(day.date);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(kv.size, 5);
  await forgetAccount(cache, 'https://api.example.com', 'user_a');
  assert.equal(
    await mobilePlanner('https://api.example.com', { userId: 'user_a', getToken: async () => null }, cache).cachedDay(day.date),
    null,
  );
  assert.deepEqual(
    await mobilePlanner('https://api.example.com', { userId: 'user_b', getToken: async () => null }, cache).cachedDay(day.date),
    day,
  );
  assert.deepEqual(
    await mobilePlanner('http://127.0.0.1:8787', { userId: 'user_a', getToken: async () => null }, cache).cachedDay(day.date),
    day,
  );
  assert.equal(kv.size, 4);
  assert.ok(kept.every((k) => kv.has(k)));
});
