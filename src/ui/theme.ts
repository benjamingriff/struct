import type { ChunkIcon } from '../domain/types.ts';

export const colors = {
  /** Cobalt for the active row, kept-clear time and actions. feedr's default dark-mode accent. */
  onDarkAccent: '#6F86FF',
  /** Dark ink, for ticks drawn on the accent. */
  ink: '#141218',
  time: '#C5C1CB',
  muted: '#AAA5B5',
  chevron: '#6B6773',
  rail: '#484551',
  circle: '#A6A1B1',
  track: '#343039',
  /** The active block's progress bar, in the accent. */
  fill: '#6F86FF',
} as const;

// Font family names are the keys passed to useFonts in App.tsx.
export const fonts = {
  serif: 'DMSerifDisplay_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/** Tint (circle background) and stroke colour for each chunk icon. */
export const chunkTint: Record<ChunkIcon, { bg: string; fg: string }> = {
  run: { bg: '#FCE6DE', fg: '#C0573A' },
  laptop: { bg: '#E4E8FB', fg: '#4357B8' },
  mail: { bg: '#FCE7F0', fg: '#B8497A' },
  bowl: { bg: '#E9E1FA', fg: '#6E4FC9' },
  paw: { bg: '#EAF4EC', fg: '#3F8A55' },
  camera: { bg: '#FFEAD6', fg: '#AB550F' },
  video: { bg: '#D4ECFF', fg: '#1465A3' },
  star: { bg: '#EEE9FC', fg: '#5B3FC4' },
  pot: { bg: '#FDF6E1', fg: '#A67C12' },
};
