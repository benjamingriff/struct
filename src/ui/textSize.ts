import { useWindowDimensions } from 'react-native';

/** xxxL, the largest standard iOS text size, as React Native reports it. The accessibility sizes start at 1.786. */
export const LARGEST_STANDARD = 1.353;

/**
 * Layout for the current text size. `stacked` is true at the accessibility sizes, where a time column and a
 * one-line row leave no room for a title. `scale` is how far fixed-size parts grow, from 1 up to xxxL.
 */
export function useTextSize() {
  const { fontScale } = useWindowDimensions();
  return { stacked: fontScale > 1.5, scale: Math.min(Math.max(fontScale, 1), LARGEST_STANDARD) };
}
