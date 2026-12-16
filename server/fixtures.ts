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
    /** A mobile session token, as the Clerk app sign-in issues. */
    token(sub: string, claims: Record<string, unknown> = {}, cat = 'cl_B7d4PD111AAA') {
      return jwt({ typ: 'JWT', cat }, { sid: 'sess_local', ...claims, sub });
    },
    /** A connector's OAuth access token in Clerk's JWT format, issued for `aud` with the profile scope. */
    oauth(sub: string, aud: unknown, claims: Record<string, unknown> = {}, typ = 'at+jwt') {
      return jwt({ typ }, { client_id: 'client_local', jti: 'oat_local', scope: 'profile offline_access', aud, ...claims, sub });
    },
  };

  function jwt(header: Record<string, unknown>, claims: Record<string, unknown>) {
    const now = Math.floor(Date.now() / 1000);
    const data = `${encode({ alg: 'RS256', kid: 'test', ...header })}.${encode({ iss: issuer, iat: now, nbf: now, exp: now + 3600, ...claims })}`;
    return `${data}.${sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
  }
}
