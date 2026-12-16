import type { ClerkClient } from '@clerk/backend';
import { decodeJwt } from '@clerk/backend/jwt';

// Connectors must ask for this scope. Clerk's MCP guide requires it too.
export const requiredScope = 'profile';

/**
 * OAuth on /mcp, with Clerk as the authorisation server. `publicUrl` is the origin the API is
 * served from: the resource, and the audience every token must carry, is exactly `<origin>/mcp`.
 * Throws for anything but a bare https origin (http only on loopback), so a bad value fails at boot.
 */
export function mcpOAuth(publicUrl: string, issuer: string) {
  const url = new URL(publicUrl);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.href !== url.origin + '/') {
    throw new Error('publicUrl must be a bare https origin, like https://planner.example.com');
  }
  const resource = url.origin + '/mcp';
  const metadataUrl = url.origin + '/.well-known/oauth-protected-resource/mcp';
  return {
    resource,
    // RFC 9728 protected-resource metadata, served at metadataUrl.
    metadata: {
      resource,
      authorization_servers: [issuer],
      bearer_methods_supported: ['header'],
      scopes_supported: [requiredScope],
      resource_name: 'struct',
    },
    /** A WWW-Authenticate challenge that points a connector at the metadata (RFC 9728 §5.1, RFC 6750 §3). */
    challenge(error?: 'invalid_token' | 'insufficient_scope') {
      return `Bearer ${error ? `error="${error}", ` : ''}scope="${requiredScope}", resource_metadata="${metadataUrl}"`;
    },
  };
}

/**
 * Verifies a Clerk OAuth access token issued to a connector for `resource`. Returns the Clerk user
 * it acts for, the same subject a mobile session token carries, or the RFC 6750 error to send.
 * Session tokens, API keys and M2M tokens are refused. JWT access tokens must also name `issuer`,
 * which the SDK does not check on OAuth tokens. Clerk checks opaque tokens against this instance.
 */
export async function verifyConnector(clerk: ClerkClient, token: string, { resource, issuer }: { resource: string; issuer: string }) {
  const request = new Request(resource, { headers: { Authorization: 'Bearer ' + token } });
  // Always pass audience: without it Clerk accepts an OAuth token issued for any resource.
  const state = await clerk.authenticateRequest(request, { acceptsToken: 'oauth_token', audience: resource });
  // Clerk unreachable or misconfigured: a server error, so the connector keeps its token.
  if (state.reason === 'unexpected-error' || state.reason === 'secret-key-invalid') throw new Error('OAuth verification unavailable');
  const auth = state.toAuth();
  const userId = auth?.tokenType === 'oauth_token' && auth.isAuthenticated ? auth.userId : null;
  if (!userId?.startsWith('user_')) {
    return { error: 'invalid_token' } as const;
  }
  if (token.split('.').length === 3 && decodeJwt(token).payload.iss !== issuer) return { error: 'invalid_token' } as const;
  if (!auth?.scopes?.includes(requiredScope)) return { error: 'insufficient_scope' } as const;
  return { userId };
}
