import { serve } from '@hono/node-server';
import postgres from 'postgres';
import { plannerApi } from './api.ts';
import { testSessions } from './fixtures.ts';

const url = process.env.PLANNER_DATABASE_URL;
if (!url) throw new Error('Use npm run api:local');
const sessions = testSessions();
const api = plannerApi(postgres(url), sessions.auth);
serve({ fetch: api.fetch, hostname: '127.0.0.1', port: 8787 }, () => {
  console.log('Disposable planner at http://127.0.0.1:8787. Local tokens expire in one hour.');
  for (const user of ['user_alex', 'user_sam']) console.log(user, sessions.token(user));
});
