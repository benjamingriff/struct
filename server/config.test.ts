/// <reference types="node" />
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { clerkIssuer, serverConfig } from './config.ts';

const publishableKey = 'pk_test_' + Buffer.from('struct-dev.clerk.accounts.dev$').toString('base64');
const env = {
  DATABASE_URL: 'postgresql://user:secret-password@postgres.railway.internal:5432/railway',
  CLERK_PUBLISHABLE_KEY: publishableKey,
  CLERK_SECRET_KEY: 'sk_test_secret-value',
  CLERK_JWT_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }).toString(),
};

test('the issuer is the Frontend API encoded in the publishable key', () => {
  assert.equal(clerkIssuer(publishableKey), 'https://struct-dev.clerk.accounts.dev');
  assert.throws(() => clerkIssuer('pk_test_' + Buffer.from('no-terminator').toString('base64')));
});

test('the API gets Clerk settings, parties and the public origin from the environment', () => {
  const { port, api } = serverConfig({
    ...env,
    PORT: '3000',
    CLERK_AUTHORIZED_PARTIES: ' https://a.example, https://b.example ',
    PUBLIC_URL: 'https://api.example',
  });
  assert.equal(port, 3000);
  assert.equal(api.issuer, 'https://struct-dev.clerk.accounts.dev');
  assert.deepEqual(api.authorizedParties, ['https://a.example', 'https://b.example']);
  assert.equal(api.publicUrl, 'https://api.example');

  const defaults = serverConfig({ ...env, PUBLIC_URL: '' });
  assert.equal(defaults.port, 8080);
  assert.deepEqual(defaults.api.authorizedParties, []);
  assert.equal('publicUrl' in defaults.api, false);
});

test('invalid settings fail by name without echoing values', () => {
  for (const [name, value] of [
    ['DATABASE_URL', 'https://example.com'],
    ['CLERK_SECRET_KEY', undefined],
    ['CLERK_JWT_KEY', 'not a key'],
    ['PUBLIC_URL', 'http://api.example'],
    ['PUBLIC_URL', 'https://api.example/mcp'],
    ['CLERK_AUTHORIZED_PARTIES', 'struct.app'],
  ] as const) {
    assert.throws(
      () => serverConfig({ ...env, [name]: value }),
      (error: Error) => error.message.endsWith(': ' + name) && !error.message.includes('secret'),
    );
  }
});
