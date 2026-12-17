import { localDate } from '../domain/planner.ts';
import type { ImportResult, LocalImport } from '../domain/transfer.ts';
import type { PersonalPlanner, SavedPersonal } from './days.ts';
import type { mobilePlanner } from './planner.ts';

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

/** A previewed copy, bound to the account and local date it was made for. */
export type PreparedCopy = { userId: string; today: string; copy: LocalImport };

/** Reads the device once, skipping days before today, and builds the copy to preview. The device is never changed. */
export async function prepareCopy(personal: Pick<PersonalPlanner, 'saved'>, userId: string, today: string): Promise<PreparedCopy> {
  return { userId, today, copy: importable(await personal.saved(today), today) };
}

/**
 * Sends exactly the previewed copy, and only while the same account is signed in on the same local date.
 * Returns null without sending when either changed: discard the preview and build a new one.
 */
export async function sendCopy(
  remote: Pick<ReturnType<typeof mobilePlanner>, 'importLocal'>,
  prepared: PreparedCopy,
  current: { userId: string; today: string },
): Promise<ImportResult | null> {
  if (prepared.userId !== current.userId || prepared.today !== current.today) return null;
  return remote.importLocal(prepared.copy);
}
