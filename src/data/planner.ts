import type { SQLiteStorage } from 'expo-sqlite/kv-store';
import { chunk, chunkId, localDate, plan, preferences, type Chunk, type Plan, type Preferences } from '../domain/planner.ts';
import { importResult, localImport, type LocalImport } from '../domain/transfer.ts';

export type Session = { userId: string; getToken: () => Promise<string | null> };
export type Cache = Pick<SQLiteStorage, 'getItem' | 'setItem'>;

export class PlannerError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Planner request failed (${status})`);
    this.status = status;
  }
}

function decodeDay(raw: string | null) {
  try {
    return raw ? plan.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Create one adapter per signed-in account. */
export function mobilePlanner(baseUrl: string, { userId, getToken }: Session, cache?: Cache) {
  const storage = async () => cache ?? (await import('expo-sqlite/kv-store')).Storage;
  const key = (date: string) => JSON.stringify(['planner', baseUrl, userId, date]);

  async function request(path: string, method = 'GET', body?: unknown): Promise<unknown> {
    const token = await getToken();
    if (!token) throw new PlannerError(401);
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Planner-Account': userId,
        'X-Planner-Unlocked-Clear': '1',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new PlannerError(response.status);
    if (response.status !== 204) return response.json();
    return null;
  }

  async function remember(value: unknown) {
    const day = plan.parse(value);
    try {
      const db = await storage();
      await db.setItem(key(day.date), (raw) => {
        const previous = decodeDay(raw);
        return JSON.stringify(previous && previous.revision > day.revision ? previous : day);
      });
    } catch {
      // Cache failure must not turn a committed save into a retry.
    }
    return day;
  }

  return {
    async cachedDay(date: string) {
      const db = await storage();
      return decodeDay(await db.getItem(key(localDate.parse(date))));
    },
    async day(date: string) {
      return remember(await request('/days/' + localDate.parse(date)));
    },
    async saveDay(day: Plan) {
      return remember(await request('/days', 'PUT', plan.parse(day)));
    },
    async preferences() {
      return preferences.parse(await request('/preferences'));
    },
    async savePreferences(value: Preferences) {
      return preferences.parse(await request('/preferences', 'PUT', preferences.parse(value)));
    },
    async chunks() {
      return chunk.array().parse(await request('/chunks'));
    },
    async saveChunk(value: Chunk) {
      return chunk.parse(await request('/chunks', 'PUT', chunk.parse(value)));
    },
    async deleteChunk(id: string) {
      await request('/chunks/' + chunkId.parse(id), 'DELETE');
    },
    /** Insert-only copy into this account. Safe to retry: anything already there is reported as skipped. */
    async importLocal(value: LocalImport) {
      return importResult.parse(await request('/import', 'POST', localImport.parse(value)));
    },
  };
}
