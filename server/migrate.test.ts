/// <reference types="node" />
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import postgres from 'postgres';
import { migrate } from './migrate.ts';

const url = process.env.PLANNER_DATABASE_URL;
if (!url) throw new Error('Use npm run test:db');
const admin = postgres(url, { onnotice: () => {} });
const opened: postgres.Sql[] = [];

after(async () => {
  await Promise.all(opened.map((sql) => sql.end()));
  await admin.end();
});

/** A connection to a new empty database on the disposable server. */
async function emptyDatabase() {
  const name = 'migrate_' + Math.random().toString(36).slice(2);
  await admin.unsafe(`create database ${name}`);
  const target = new URL(url!);
  target.pathname = '/' + name;
  const sql = postgres(target.href, { onnotice: () => {} });
  opened.push(sql);
  return sql;
}

async function tables(sql: postgres.Sql) {
  const rows = await sql`select tablename from pg_tables where schemaname = 'public' order by tablename`;
  return rows.map((row) => row.tablename);
}

test('concurrent and repeated runs apply each repository migration once', async () => {
  const sql = await emptyDatabase();
  const files = (await readdir(new URL('./migrations/', import.meta.url))).filter((file) => file.endsWith('.sql')).sort();
  const runs = await Promise.all([migrate(sql), migrate(sql), migrate(sql)]);
  assert.deepEqual(runs.flat().sort(), files);
  assert.deepEqual(await migrate(sql), []);
  const recorded = await sql`select name from schema_migrations order by name`;
  assert.deepEqual(
    recorded.map((row) => row.name),
    files,
  );
  assert.ok((await tables(sql)).includes('planner_days'));
});

test('a failing or self-committing migration applies nothing', async () => {
  const sql = await emptyDatabase();
  const directory = await mkdtemp(join(tmpdir(), 'migrations-'));
  const migrations = pathToFileURL(directory + '/');
  await writeFile(join(directory, '001_good.sql'), 'create table kept (id int);');
  await writeFile(join(directory, '002_bad.sql'), 'create table lost (id int);\nselect missing_column from kept;');
  await assert.rejects(migrate(sql, migrations), /missing_column/);
  assert.deepEqual(await tables(sql), []);

  await writeFile(join(directory, '002_bad.sql'), 'begin;\ncreate table lost (id int);\ncommit;');
  await assert.rejects(migrate(sql, migrations), /002_bad\.sql must not begin or end its own transaction/);
  assert.deepEqual(await tables(sql), []);

  // PL/pgSQL blocks are not transaction control.
  await rm(join(directory, '002_bad.sql'));
  await writeFile(join(directory, '002_function.sql'), 'create function noop() returns void as $$\nbegin\nend;\n$$ language plpgsql;');
  assert.deepEqual(await migrate(sql, migrations), ['001_good.sql', '002_function.sql']);
});
