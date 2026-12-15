import type { ChunkIcon } from '../domain/types.ts';

export const colors = {
  ink: '#141218',
  ink2: '#2A2730',
  muted: '#6B6773',
  earlierMuted: '#504C58',
  accent: '#5B3FC4',
  accentSoft: '#EEE9FC',
  accentLine: '#9C86EC',
  chip: '#ECEAF1',
  flat: '#F7F6FA',
  // Text on the dark ends of the sky gradient.
  onDark: '#F2EFFB',
  onDarkMuted: '#C9C2EA',
  onDarkAccent: '#D9CEFF',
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

export const cardShadow = {
  shadowColor: '#141218',
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
} as const;
