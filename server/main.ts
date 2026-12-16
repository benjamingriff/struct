import { serve } from '@hono/node-server';
import postgres, { type Sql } from 'postgres';
import { plannerApi } from './api.ts';
import { migrationConfig, serverConfig } from './config.ts';
import { migrate } from './migrate.ts';

// The deployed API. `migrate` runs as Railway's pre-deploy step; `serve` is the container command.
// Local development uses `npm run api:local`, which never reads these variables.
const command = process.argv[2];

/** Unauthenticated liveness for Railway's deploy health check. Reports whether Postgres answers. */
async function health(sql: Sql) {
  try {
    await sql`select 1`;
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}

if (command === 'migrate') {
  const sql = postgres(migrationConfig(process.env).databaseUrl, { max: 1, onnotice: () => {} });
  try {
    const applied = await migrate(sql);
    console.log(applied.length ? 'Applied ' + applied.join(', ') : 'Schema up to date');
  } finally {
    await sql.end();
  }
} else if (command === 'serve') {
  const config = serverConfig(process.env);
  const sql = postgres(config.databaseUrl, { connect_timeout: 10 });
  const api = plannerApi(sql, config.api);
  const server = serve(
    {
      fetch: (request, env) => (new URL(request.url).pathname === '/health' ? health(sql) : api.fetch(request, env)),
      port: config.port,
    },
    ({ port }) => console.log(`Planner API listening on ${port}`),
  );
  // Railway sends SIGTERM before replacing a deployment. Finish open requests, then close the pool.
  process.once('SIGTERM', () => server.close(() => void sql.end()));
} else {
  console.error('Usage: node server/main.ts migrate|serve');
  process.exitCode = 64;
}
