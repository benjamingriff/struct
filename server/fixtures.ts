import { generateKeyPairSync, sign } from 'node:crypto';

// Only the disposable server and tests use this issuer. Every run has a different key.
export function testSessions() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const issuer = 'https://planner.test';
  const jwtKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return {
    auth: {
      jwtKey,
      issuer,
      authorizedParties: [issuer],
      // The SDK requires both fields even with offline verification via jwtKey.
      publishableKey: 'pk_test_' + Buffer.from('planner.test$').toString('base64'),
      secretKey: 'local-only',
    },
    token(sub: string, claims: Record<string, unknown> = {}, cat = 'cl_B7d4PD111AAA') {
      const now = Math.floor(Date.now() / 1000);
      const header = encode({ alg: 'RS256', typ: 'JWT', kid: 'test', cat });
      const payload = encode({ iss: issuer, sub, sid: 'sess_local', iat: now, nbf: now, exp: now + 3600, ...claims });
      const data = `${header}.${payload}`;
      return `${data}.${sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
    },
  };
}
