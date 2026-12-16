import { localDate } from '../domain/planner.ts';
import type { LocalImport } from '../domain/transfer.ts';
import type { SavedPersonal } from './days.ts';

/**
 * What this device can copy into an account for the given local today (YYYY-MM-DD). Show its counts as the
 * preview, then send this exact value with the signed-in mobilePlanner's importLocal. Discard it if the account
 * or date changes. Days before today stay on the device. Null preferences or chunks are still the defaults and
 * are not copied.
 */
export function importable(saved: SavedPersonal, today: string): LocalImport {
  const from = localDate.parse(today);
  return {
    preferences: saved.preferences,
    chunks: saved.chunks ?? [],
    days: saved.days.filter((d) => d.date >= from).map((d) => ({ ...d, revision: 0 })),
  };
}
