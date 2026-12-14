import type { Sql } from 'postgres';
import { chunk, plan, preferences, type Chunk, type Plan, type Preferences } from '../src/domain/planner.ts';

/** Scope every operation to a single authenticated account. */
export function plannerStore(sql: Sql, account: string) {
  return {
    async preferences() {
      const [row] = await sql`select wake, bed from planner_preferences where account_id = ${account}`;
      return row ? preferences.parse(row) : undefined;
    },

    async savePreferences({ wake, bed }: Preferences) {
      await sql`
        insert into planner_preferences (account_id, wake, bed) values (${account}, ${wake}, ${bed})
        on conflict (account_id) do update set wake = excluded.wake, bed = excluded.bed`;
    },

    async chunks() {
      const rows = await sql`select id, title, icon, duration from planner_chunks where account_id = ${account} order by id`;
      return rows.map((row) => chunk.parse(row));
    },

    async saveChunk({ id, title, icon, duration }: Chunk) {
      await sql`
        insert into planner_chunks (account_id, id, title, icon, duration)
        values (${account}, ${id}, ${title}, ${icon}, ${duration})
        on conflict (account_id, id) do update
        set title = excluded.title, icon = excluded.icon, duration = excluded.duration`;
    },

    async deleteChunk(id: string) {
      await sql`delete from planner_chunks where account_id = ${account} and id = ${id}`;
    },

    async day(date: string) {
      const [row] = await sql`
        select revision, wake, bed, blocks from planner_days
        where account_id = ${account} and local_date = ${date}`;
      return row ? plan.parse({ date, ...row }) : undefined;
    },

    /** A stale revision or concurrent first insert returns null without modifying the day. */
    async saveDay(day: Plan): Promise<Plan | null> {
      const { date, revision, wake, bed, blocks } = day;
      const result =
        revision === 0
          ? await sql`
            insert into planner_days (account_id, local_date, revision, wake, bed, blocks)
            values (${account}, ${date}, 1, ${wake}, ${bed}, ${sql.json(blocks)})
            on conflict (account_id, local_date) do nothing`
          : await sql`
            update planner_days set revision = revision + 1, wake = ${wake}, bed = ${bed}, blocks = ${sql.json(blocks)}
            where account_id = ${account} and local_date = ${date} and revision = ${revision}`;
      return result.count === 1 ? { ...day, revision: revision + 1 } : null;
    },
  };
}
