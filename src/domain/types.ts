import type { Minutes } from './time.ts';

/** Icon keys the UI knows how to draw. */
export const chunkIcons = ['run', 'laptop', 'mail', 'bowl', 'paw', 'pot', 'camera', 'video', 'star'] as const;
export type ChunkIcon = (typeof chunkIcons)[number];

/** A chunk placed on a day: a titled block with a start and end time. */
export type Block = {
  id: string;
  title: string;
  start: Minutes;
  end: Minutes;
  icon: ChunkIcon;
  done: boolean;
  /** Missing on legacy blocks. Clear time is reserved, never a task. */
  timing?: 'flexible' | 'fixed' | 'clear';
  /** Only clear intervals use this flag. Legacy clear intervals are locked. */
  unlocked?: true;
};

/** One day's plan. Wake and bed bound the day; blocks sit between them. */
export type DayPlan = {
  date: Date;
  wake: Minutes;
  bed: Minutes;
  blocks: Block[];
};
