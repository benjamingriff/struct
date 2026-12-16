import type { Sql } from 'postgres';
import { chunk, chunkId, localDate, plan, preferences, type Plan } from '../src/domain/planner.ts';
import { localImport } from '../src/domain/transfer.ts';
import { DEFAULT_BED, DEFAULT_WAKE } from '../src/domain/sample.ts';
import { plannerStore } from './store.ts';

/** Only pass an authenticated subject. Mobile and MCP share these validation and conflict rules. */
export function plannerService(sql: Sql, subject: string) {
  const store = plannerStore(sql, subject);

  async function getPreferences() {
    return (await store.preferences()) ?? { wake: DEFAULT_WAKE, bed: DEFAULT_BED };
  }

  return {
    preferences: getPreferences,
    async savePreferences(input: unknown) {
      const value = preferences.parse(input);
      await store.savePreferences(value);
      return value;
    },

    chunks: store.chunks,
    async saveChunk(input: unknown) {
      const value = chunk.parse(input);
      await store.saveChunk(value);
      return value;
    },
    deleteChunk: (id: unknown) => store.deleteChunk(chunkId.parse(id)),

    async day(key: unknown): Promise<Plan> {
      const date = localDate.parse(key);
      return (await store.day(date)) ?? { date, revision: 0, ...(await getPreferences()), blocks: [] };
    },
    saveDay: (input: unknown) => store.saveDay(plan.parse(input)),
    importLocal: (input: unknown) => store.importLocal(localImport.parse(input)),
  };
}
