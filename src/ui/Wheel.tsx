import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { fonts } from './theme.ts';
import { LARGEST_STANDARD, useTextSize } from './textSize.ts';

// A wheel row at the default text size. Rows, numbers and units grow with text up to xxxL, then stop, so a column
// keeps three readable rows at any size.
const ROW = 40;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * One snapping column of the numbers 0 to max. Scroll it or tap a number. It reports each number that reaches the
 * centre, as it passes, so the value shown is always the value kept. It is uncontrolled after mount: give its owner a
 * new key to show a value that changed elsewhere, which also drops any scroll still running.
 */
function Column({
  compact,
  row,
  initial,
  max,
  label,
  format,
  change,
}: {
  compact?: boolean;
  /** Row height in points, ROW grown with the text size. */
  row: number;
  initial: number;
  max: number;
  label: string;
  format: (n: number) => string;
  change: (n: number) => void;
}) {
  const first = Math.min(max, Math.max(0, initial));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const centred = useRef(first);
  const [shown, setShown] = useState(first);
  const place = (n: number, animated: boolean) => scroll.current?.scrollTo({ y: n * row, animated });
  // Expo Web reports a final scroll shortly after scrolling stops, even once the column is gone, from a detached
  // element at 0. Ignore everything after unmount so a switched field or a closed sheet never receives it.
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    scroll.current?.scrollTo({ y: centred.current * row, animated: false });
    return () => {
      live.current = false;
    };
  }, [row]);
  const settle = (n: number) => {
    if (!live.current || n === centred.current) return;
    centred.current = n;
    setShown(n);
    change(n);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    settle(Math.min(max, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / row))));
  // Jump without animating, so no scroll event can report a number passed on the way.
  const step = (delta: number) => {
    const n = Math.min(max, Math.max(0, centred.current + delta));
    place(n, false);
    settle(n);
  };
  return (
    <View
      accessible
      focusable
      // iOS gives role="slider" no trait. Only 'adjustable' lets VoiceOver swipe up and down, which sends increment and
      // decrement without declaring them; declared, they would also be listed as custom actions.
      {...(Platform.OS === 'ios'
        ? { accessibilityRole: 'adjustable' as const }
        : { role: 'slider' as const, accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }] })}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={shown}
      aria-valuetext={format(shown)}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      // Expo Web: arrow keys step a focused column, up for more as on any slider.
      onKeyDown={(e: { key?: string; nativeEvent: { key?: string }; preventDefault?: () => void }) => {
        const key = e.nativeEvent.key ?? e.key;
        if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
        e.preventDefault?.();
        step(key === 'ArrowUp' ? 1 : -1);
      }}
      style={{ height: row * (compact ? 3 : 5), width: 92 * (row / ROW), flex: compact ? 1 : undefined }}
    >
      <ScrollView
        ref={scroll}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={row}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onLayout={() => place(centred.current, false)}
        style={webSnap}
        contentContainerStyle={{ paddingVertical: row * (compact ? 1 : 2) }}
      >
        {Array.from({ length: max + 1 }, (_, n) => (
          // The column reads as one slider, so its numbers are for sight and touch only, never tab stops.
          <Pressable
            key={n}
            accessible={false}
            tabIndex={-1}
            onPress={() => step(n - centred.current)}
            style={[s.row, { height: row }, webAlign]}
          >
            <Text maxFontSizeMultiplier={LARGEST_STANDARD} style={[s.number, n === shown ? s.centre : Math.abs(n - shown) > 1 && s.far]}>
              {format(n)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * An hours column and a minutes column for any minute of the day, or a duration. `maxHours` is 24 where 24:00 or a
 * whole day is valid; minutes past it are still offered, so check the result. `value` must be one the columns can
 * show, from 0 to maxHours:59. Key it by whatever else can change the value, such as the field it edits or a preset,
 * so a new value remounts it.
 */
export function TimeWheels({
  value,
  change,
  label,
  compact,
  maxHours,
  duration,
}: {
  value: number;
  change: (minutes: number) => void;
  /** Read before "hours" and "minutes", like "Start" or "Bedtime". */
  label: string;
  compact?: boolean;
  maxHours: 23 | 24;
  duration?: boolean;
}) {
  const [first] = useState(() => ({ hours: Math.min(maxHours, Math.floor(value / 60)), minutes: value % 60 }));
  const row = ROW * useTextSize().scale;
  const parts = useRef(first);
  // Both columns can settle in one frame, so compose from the latest parts rather than the last render.
  const update = (next: Partial<typeof parts.current>) => {
    parts.current = { ...parts.current, ...next };
    change(parts.current.hours * 60 + parts.current.minutes);
  };
  return (
    <View style={[s.pair, { height: row * (compact ? 3 : 5) }, compact && s.compactPair]}>
      <View pointerEvents="none" style={[s.band, { top: row * (compact ? 1 : 2), height: row }]} />
      <Column
        compact={compact}
        row={row}
        initial={first.hours}
        max={maxHours}
        label={label + ' hours'}
        format={duration ? String : pad}
        change={(hours) => update({ hours })}
      />
      <Text maxFontSizeMultiplier={LARGEST_STANDARD} style={duration ? [s.unit, { width: 34 * (row / ROW) }] : s.colon}>
        {duration ? 'hr' : ':'}
      </Text>
      <Column
        compact={compact}
        row={row}
        initial={first.minutes}
        max={59}
        label={label + ' minutes'}
        format={pad}
        change={(minutes) => update({ minutes })}
      />
      {duration ? (
        <Text maxFontSizeMultiplier={LARGEST_STANDARD} style={[s.unit, { width: 34 * (row / ROW) }]}>
          min
        </Text>
      ) : null}
    </View>
  );
}

// Expo Web has no snapToInterval, so CSS snapping stands in for it.
const webSnap = Platform.OS === 'web' ? ({ scrollSnapType: 'y mandatory' } as ViewStyle) : undefined;
const webAlign = Platform.OS === 'web' ? ({ scrollSnapAlign: 'center' } as ViewStyle) : undefined;

const s = StyleSheet.create({
  compactPair: { marginVertical: 4 },
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginVertical: 12 },
  band: { position: 'absolute', left: 0, right: 0, borderRadius: 9, backgroundColor: '#29272F' },
  row: { alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: fonts.medium, fontSize: 24, color: '#B2ADBD', fontVariant: ['tabular-nums'] },
  centre: { fontFamily: fonts.semibold, color: '#fff' },
  far: { color: '#5F5B68' },
  colon: { fontFamily: fonts.semibold, fontSize: 22, color: '#fff', paddingBottom: 3 },
  unit: { fontFamily: fonts.semibold, fontSize: 16, color: '#fff' },
});
