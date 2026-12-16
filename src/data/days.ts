import { dateKey } from '../domain/day.ts';
import { chunk, chunkId, localDate, plan, preferences, type Plan, type Chunk, type Preferences } from '../domain/planner.ts';
import { DEFAULT_BED, DEFAULT_WAKE, sampleDay } from '../domain/sample.ts';
import { PlannerError, type mobilePlanner, type Cache } from './planner.ts';

type Remote = ReturnType<typeof mobilePlanner>;
export type Planner = Pick<Remote, 'day' | 'saveDay' | 'cachedDay' | 'chunks'>;

// Write a whole day only if the stored revision still matches the one the caller read.
async function saveRevision(storage: Cache, key: string, day: Plan) {
  const saved = plan.parse({ ...day, revision: day.revision + 1 });
  await storage.setItem(key, (raw) => {
    if ((raw ? plan.parse(JSON.parse(raw)).revision : 0) !== day.revision) throw new PlannerError(409);
    return JSON.stringify(saved);
  });
  return saved;
}

// Local profiles use the same revision and calendar semantics as a connected session.
export function localPlanner(person: string, storage: Cache, launch = new Date()): Planner {
  const key = (date: string) => JSON.stringify(['local', person, date]);
  const first = key('first');
  return {
    async day(date) {
      const raw = await storage.getItem(key(date));
      if (raw) return plan.parse(JSON.parse(raw));
      if (person === 'Ada' && !(await storage.getItem(first))) await storage.setItem(first, (previous) => previous ?? dateKey(launch));
      const seed = person === 'Ada' && date === (await storage.getItem(first));
      return { date, revision: 0, wake: DEFAULT_WAKE, bed: DEFAULT_BED, blocks: seed ? sampleDay(launch).blocks : [] };
    },
    saveDay: (day) => saveRevision(storage, key(day.date), day),
    async chunks(): Promise<Chunk[]> {
      return sampleDay(launch)
        .blocks.filter((b) => ['deep', 'walk', 'lunch', 'inbox', 'dinner'].includes(b.id))
        .map(({ id, title, icon, start, end }) => ({ id, title, icon, duration: end - start }));
    },
    async cachedDay() {
      return null;
    },
  };
}

// A small editable library for a personal planner that has never changed its chunks. Sorted by ID like the API.
const starterChunks: Chunk[] = [
  { id: 'admin', title: 'Admin', icon: 'mail', duration: 30 },
  { id: 'deep-work', title: 'Deep work', icon: 'laptop', duration: 90 },
  { id: 'dinner', title: 'Cook dinner', icon: 'pot', duration: 45 },
  { id: 'exercise', title: 'Exercise', icon: 'run', duration: 45 },
  { id: 'lunch', title: 'Lunch', icon: 'bowl', duration: 45 },
];

/** Only what the person actually saved. Null means still on the defaults. */
export type SavedPersonal = { preferences: Preferences | null; chunks: Chunk[] | null; days: Plan[] };

export type PersonalPlanner = Pick<
  Remote,
  'day' | 'saveDay' | 'cachedDay' | 'chunks' | 'preferences' | 'savePreferences' | 'saveChunk' | 'deleteChunk'
> & { saved(): Promise<SavedPersonal> };

/**
 * The single on-device planner, stored in the SQLite key-value store and separate from the Ada and Rory demo keys.
 * Unsaved days start empty with the current wake and bed preferences. A saved day keeps its own bounds.
 * Use saved() to offer an opt-in transfer of real plans when connecting an account.
 */
export function personalPlanner(storage: Cache): PersonalPlanner {
  const key = (...path: string[]) => JSON.stringify(['personal', ...path]);
  const read = async <T>(k: string, parse: (value: unknown) => T) => {
    const raw = await storage.getItem(k);
    return raw === null ? null : parse(JSON.parse(raw));
  };
  const library = (raw: string | null) => (raw === null ? starterChunks.map((c) => ({ ...c })) : chunk.array().parse(JSON.parse(raw)));
  const updateLibrary = (change: (list: Chunk[]) => Chunk[]) =>
    storage.setItem(key('chunks'), (raw) => JSON.stringify(change(library(raw))));
  const getPreferences = async () => (await read(key('preferences'), preferences.parse)) ?? { wake: DEFAULT_WAKE, bed: DEFAULT_BED };
  const savedDates = async () => (await read(key('days'), localDate.array().parse)) ?? [];

  return {
    async day(date) {
      const k = localDate.parse(date);
      return (await read(key('day', k), plan.parse)) ?? { date: k, revision: 0, ...(await getPreferences()), blocks: [] };
    },
    async saveDay(day) {
      const { date } = plan.parse(day);
      // Index first so a saved day is never missing from saved(). A failed save leaves a harmless extra date.
      await storage.setItem(key('days'), (raw) => {
        const dates: string[] = raw === null ? [] : localDate.array().parse(JSON.parse(raw));
        return JSON.stringify(dates.includes(date) ? dates : [...dates, date].sort());
      });
      return saveRevision(storage, key('day', date), day);
    },
    // The store is the source of truth, so there is no separate offline snapshot.
    async cachedDay() {
      return null;
    },
    preferences: getPreferences,
    async savePreferences(value) {
      const saved = preferences.parse(value);
      await storage.setItem(key('preferences'), JSON.stringify(saved));
      return saved;
    },
    async chunks() {
      return library(await storage.getItem(key('chunks')));
    },
    async saveChunk(value) {
      const saved = chunk.parse(value);
      await updateLibrary((list) => [...list.filter((c) => c.id !== saved.id), saved].sort((a, b) => (a.id < b.id ? -1 : 1)));
      return saved;
    },
    async deleteChunk(id) {
      const target = chunkId.parse(id);
      await updateLibrary((list) => list.filter((c) => c.id !== target));
    },
    async saved() {
      const days = await Promise.all((await savedDates()).map((date) => read(key('day', date), plan.parse)));
      return {
        preferences: await read(key('preferences'), preferences.parse),
        chunks: await read(key('chunks'), chunk.array().parse),
        days: days.filter((d) => d !== null),
      };
    },
  };
}

export type Snapshot = { day: Plan | null; problem?: string };

export async function loadDay(source: Planner, date: string): Promise<Snapshot> {
  try {
    return { day: await source.day(date) };
  } catch (error) {
    if (error instanceof PlannerError && [401, 403].includes(error.status)) return { day: null, problem: 'Sign in again' };
    const day = await source.cachedDay(date).catch(() => null);
    return { day, problem: day ? 'Cached · Read only' : 'Could not load plan' };
  }
}
