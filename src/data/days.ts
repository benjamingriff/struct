import { dateKey } from '../domain/day.ts';
import { plan, type Plan, type Chunk } from '../domain/planner.ts';
import { DEFAULT_BED, DEFAULT_WAKE, sampleDay } from '../domain/sample.ts';
import { PlannerError, type mobilePlanner, type Cache } from './planner.ts';

export type Planner = Pick<ReturnType<typeof mobilePlanner>, 'day' | 'saveDay' | 'cachedDay' | 'chunks'>;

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
    async saveDay(day) {
      const saved = plan.parse({ ...day, revision: day.revision + 1 });
      await storage.setItem(key(day.date), (raw) => {
        if ((raw ? plan.parse(JSON.parse(raw)).revision : 0) !== day.revision) throw new PlannerError(409);
        return JSON.stringify(saved);
      });
      return saved;
    },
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
