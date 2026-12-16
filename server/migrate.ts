import { readdir, readFile } from 'node:fs/promises';
import type { Sql } from 'postgres';

const migrations = new URL('./migrations/', import.meta.url);
// Statements that would end the runner's transaction early. PL/pgSQL blocks use `begin` without a semicolon.
const transactionControl = /^\s*(begin|start\s+transaction|commit|rollback)\s*;/im;

/**
 * Apply pending `.sql` files in name order and record each in schema_migrations.
 * Everything runs in one transaction under an advisory lock, so a failure applies nothing
 * and concurrent or repeated runs are safe. Returns the names applied.
 */
export async function migrate(sql: Sql, directory = migrations): Promise<string[]> {
  const files = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('schema_migrations'))`;
    await tx`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await tx`select name from schema_migrations`).map((row) => row.name as string));
    const applied: string[] = [];
    for (const file of files) {
      if (done.has(file)) continue;
      const text = await readFile(new URL(file, directory), 'utf8');
      if (transactionControl.test(text)) throw new Error(`${file} must not begin or end its own transaction`);
      await tx.unsafe(text);
      await tx`insert into schema_migrations (name) values (${file})`;
      applied.push(file);
    }
    return applied;
  });
}
