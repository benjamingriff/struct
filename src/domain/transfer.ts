import { z } from 'zod';
import { chunk, plan, preferences } from './planner.ts';

const unique = (keys: string[]) => new Set(keys).size === keys.length;

/**
 * Saved device data to copy into the signed-in account. Copying only inserts: anything the account
 * already has is skipped. A day's revision is ignored and every copied day is created as a new day.
 */
export const localImport = z.strictObject({
  preferences: preferences.nullable(),
  chunks: chunk
    .array()
    .max(1000)
    .refine((list) => unique(list.map((c) => c.id)), 'Duplicate chunk ID'),
  days: plan
    .array()
    .max(1000)
    .refine((list) => unique(list.map((d) => d.date)), 'Duplicate date'),
});
export type LocalImport = z.infer<typeof localImport>;

const outcome = z.strictObject({ copied: z.array(z.string()), skipped: z.array(z.string()) });

/** Chunk IDs and dates sent by the import, split by whether the account received them. 'none' means no preferences were sent. */
export const importResult = z.strictObject({
  preferences: z.enum(['copied', 'skipped', 'none']),
  chunks: outcome,
  days: outcome,
});
export type ImportResult = z.infer<typeof importResult>;
