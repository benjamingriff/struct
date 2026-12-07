import type { Minutes } from './time.ts';

/** Icon keys the UI knows how to draw. */
export type ChunkIcon = 'run' | 'laptop' | 'mail' | 'bowl' | 'paw' | 'pot';

/** A chunk placed on a day: a titled block with a start and end time. */
export type Block = {
  id: string;
  title: string;
  start: Minutes;
  end: Minutes;
  icon: ChunkIcon;
  done: boolean;
};

/** One day's plan. Wake and bed bound the day; blocks sit between them. */
export type DayPlan = {
  date: Date;
  wake: Minutes;
  bed: Minutes;
  blocks: Block[];
};
