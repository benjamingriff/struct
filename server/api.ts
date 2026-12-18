import { createClerkClient } from '@clerk/backend';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Sql } from 'postgres';
import { ZodError } from 'zod';
import { plan, type Plan } from '../src/domain/planner.ts';
import { withLock } from '../src/domain/schedule.ts';
import { plannerMcp } from './mcp.ts';
import { mcpOAuth, verifyConnector } from './oauth.ts';
import { plannerService } from './service.ts';

// Published clients strictly parse every block, including the response to a save.
function mobileDay(day: Plan, supportsUnlock: boolean) {
  if (supportsUnlock) return day;
  return { ...day, blocks: day.blocks.map((b) => (b.unlocked ? withLock(b, true) : b)) };
}

type ClerkConfig = {
  jwtKey: string;
  publishableKey: string;
  secretKey: string;
  /** Clerk's Frontend API URL. It issues both session tokens and connector OAuth tokens. */
  issuer: string;
  authorizedParties: string[];
  /** The API's public origin, such as https://planner.example.com. Without it /mcp is off. */
  publicUrl?: string;
};

/**
 * The planner HTTP API. REST routes accept only Clerk session tokens from the mobile app.
 * /mcp accepts only Clerk OAuth access tokens issued to connectors for `<publicUrl>/mcp`.
 */
export function plannerApi(sql: Sql, { issuer, authorizedParties, publicUrl, ...keys }: ClerkConfig) {
  const clerk = createClerkClient({ ...keys, telemetry: { disabled: true } });
  const oauth = publicUrl ? mcpOAuth(publicUrl, issuer) : null;
  const app = new Hono<{ Variables: { planner: ReturnType<typeof plannerService> } }>();
  const bearer = (header: string | undefined) => /^Bearer (\S+)$/i.exec(header ?? '')?.[1];

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.use('*', bodyLimit({ maxSize: 5 * 1024 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));
  app.onError((error, c) => {
    if (error instanceof ZodError || error instanceof SyntaxError) return c.json({ error: 'invalid_request' }, 400);
    return c.json({ error: 'internal_error' }, 500);
  });

  if (oauth) {
    // A connector finds this from the challenge below, then signs in with the Clerk issuer it names.
    app.get('/.well-known/oauth-protected-resource/mcp', (c) => c.json(oauth.metadata));

    app.all('/mcp', async (c) => {
      const origin = c.req.header('Origin');
      if (origin !== undefined && !authorizedParties.includes(origin)) return c.json({ error: 'forbidden_origin' }, 403);
      const token = bearer(c.req.header('Authorization'));
      const auth = token ? await verifyConnector(clerk, token, { resource: oauth.resource, issuer }) : null;
      if (!auth?.userId) {
        // No token gets a bare challenge. A refused token gets the reason (RFC 6750 §3.1).
        const status = auth?.error === 'insufficient_scope' ? 403 : 401;
        return c.json({ error: auth?.error ?? 'unauthorized' }, status, { 'WWW-Authenticate': oauth.challenge(auth?.error) });
      }
      if (c.req.method !== 'POST') return c.body(null, 405, { Allow: 'POST' });
      const response = await plannerMcp(c.req.raw, plannerService(sql, auth.userId));
      return c.newResponse(response.body, response);
    });
  }

  app.use('*', async (c, next) => {
    const token = bearer(c.req.header('Authorization'));
    if (!token) return c.json({ error: 'unauthorized' }, 401);
    // Forward only the bearer token. No cookie fallback, refresh or browser redirects.
    const request = new Request(c.req.url, { headers: { Authorization: 'Bearer ' + token } });
    const state = await clerk.authenticateRequest(request, { acceptsToken: 'session_token', issuer });
    const { userId, sessionId, sessionClaims } = state.toAuth() ?? {};
    // Native sessions can omit azp. Check browser origins whenever one is present.
    const party = sessionClaims?.azp;
    if (!userId?.trim() || !sessionId || (party !== undefined && !authorizedParties.includes(party))) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    // A mobile client may still be holding the previous account during a session change.
    const expected = c.req.header('X-Planner-Account');
    if (expected !== undefined && expected !== userId) return c.json({ error: 'account_changed' }, 403);
    c.set('planner', plannerService(sql, userId));
    await next();
  });

  app.get('/days/:date', async (c) => {
    const day = await c.var.planner.day(c.req.param('date'));
    return c.json(mobileDay(day, c.req.header('X-Planner-Unlocked-Clear') === '1'));
  });
  app.put('/days', async (c) => {
    const supportsUnlock = c.req.header('X-Planner-Unlocked-Clear') === '1';
    const input = plan.parse(await c.req.json());
    if (!supportsUnlock && input.revision > 0) {
      // Restore the field hidden on read. The store still checks revision atomically.
      const current = await c.var.planner.day(input.date);
      if (current.revision !== input.revision) return c.json({ error: 'revision_conflict' }, 409);
      const unlocked = new Set(current.blocks.filter((b) => b.unlocked).map((b) => b.id));
      // An explicit conversion to a task wins. A block removed and re-added comes back locked.
      for (const block of input.blocks) if (block.timing === 'clear' && unlocked.has(block.id)) block.unlocked = true;
    }
    const day = await c.var.planner.saveDay(input);
    return day ? c.json(mobileDay(day, supportsUnlock)) : c.json({ error: 'revision_conflict' }, 409);
  });

  app.get('/preferences', async (c) => c.json(await c.var.planner.preferences()));
  app.put('/preferences', async (c) => c.json(await c.var.planner.savePreferences(await c.req.json())));
  app.get('/chunks', async (c) => c.json(await c.var.planner.chunks()));
  app.put('/chunks', async (c) => c.json(await c.var.planner.saveChunk(await c.req.json())));
  app.delete('/chunks/:id', async (c) => {
    await c.var.planner.deleteChunk(c.req.param('id'));
    return c.body(null, 204);
  });
  app.post('/import', async (c) => c.json(await c.var.planner.importLocal(await c.req.json())));
  return app;
}
