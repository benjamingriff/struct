import { createClerkClient } from '@clerk/backend';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Sql } from 'postgres';
import { ZodError } from 'zod';
import { plannerMcp } from './mcp.ts';
import { plannerService } from './service.ts';

type ClerkConfig = {
  jwtKey: string;
  publishableKey: string;
  secretKey: string;
  issuer: string;
  authorizedParties: string[];
};

export function plannerApi(sql: Sql, { issuer, authorizedParties, ...keys }: ClerkConfig) {
  const clerk = createClerkClient({ ...keys, telemetry: { disabled: true } });
  const app = new Hono<{ Variables: { planner: ReturnType<typeof plannerService> } }>();

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const token = /^Bearer (\S+)$/i.exec(c.req.header('Authorization') ?? '')?.[1];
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

  app.use('*', bodyLimit({ maxSize: 5 * 1024 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));
  app.onError((error, c) => {
    if (error instanceof ZodError || error instanceof SyntaxError) return c.json({ error: 'invalid_request' }, 400);
    return c.json({ error: 'internal_error' }, 500);
  });

  app.all('/mcp', async (c) => {
    const origin = c.req.header('Origin');
    if (origin !== undefined && !authorizedParties.includes(origin)) return c.json({ error: 'forbidden_origin' }, 403);
    if (c.req.method !== 'POST') return c.body(null, 405, { Allow: 'POST' });
    const response = await plannerMcp(c.req.raw, c.var.planner);
    return c.newResponse(response.body, response);
  });

  app.get('/days/:date', async (c) => c.json(await c.var.planner.day(c.req.param('date'))));
  app.put('/days', async (c) => {
    const day = await c.var.planner.saveDay(await c.req.json());
    return day ? c.json(day) : c.json({ error: 'revision_conflict' }, 409);
  });

  app.get('/preferences', async (c) => c.json(await c.var.planner.preferences()));
  app.put('/preferences', async (c) => c.json(await c.var.planner.savePreferences(await c.req.json())));
  app.get('/chunks', async (c) => c.json(await c.var.planner.chunks()));
  app.put('/chunks', async (c) => c.json(await c.var.planner.saveChunk(await c.req.json())));
  app.delete('/chunks/:id', async (c) => {
    await c.var.planner.deleteChunk(c.req.param('id'));
    return c.body(null, 204);
  });
  return app;
}
