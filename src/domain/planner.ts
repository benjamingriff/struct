import { z } from 'zod';
import { DAY_END, validSchedule } from './schedule.ts';
import { chunkIcons, type Block } from './types.ts';

// A calendar key, never an instant or a UTC conversion.
export const localDate = z.iso.date().refine((date) => !date.startsWith('0000'));
const text = z
  .string()
  .min(1)
  .max(256)
  .refine((s) => !!s.trim() && !/[\u0000\p{Surrogate}]/u.test(s));
const details = { title: text, icon: z.enum(chunkIcons) };
export const chunkId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export const chunk = z.strictObject({ id: chunkId, ...details, duration: z.int().positive().max(DAY_END) });
export type Chunk = z.infer<typeof chunk>;

const block = z
  .strictObject({
    id: text,
    ...details,
    start: z.number(),
    end: z.number(),
    done: z.boolean(),
    timing: z.enum(['flexible', 'fixed', 'clear']).optional(),
    unlocked: z.literal(true).optional(),
  })
  .refine((b) => !b.unlocked || b.timing === 'clear', 'Only clear time can carry unlocked')
  .refine((b) => b.timing !== 'clear' || !b.done, 'Protected time cannot be completed') satisfies z.ZodType<Block>;

const bounds = { wake: z.number(), bed: z.number() };
export const preferences = z.strictObject(bounds).refine((p) => validSchedule({ ...p, blocks: [] }), 'Invalid day bounds');
export type Preferences = z.infer<typeof preferences>;

// Revision zero represents an unsaved day. Writes include the revision the caller read.
export const plan = z
  .strictObject({
    date: localDate,
    revision: z.int().nonnegative().max(2147483647),
    ...bounds,
    blocks: z.array(block).max(DAY_END),
  })
  .refine(validSchedule, 'Invalid schedule');
export type Plan = z.infer<typeof plan>;
