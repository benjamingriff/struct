import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Block } from '../domain/types.ts';
import { chunkTint, colors, fonts } from './theme.ts';
import { Chevron, ChunkGlyph, Moon, Sun, Tick } from './icons.tsx';

// Building blocks of the Day timeline: a time column,
// an icon rail, then the row's content and a 24pt trailing slot.

export function ChunkIconCircle({ block, size = 28 }: { block: Pick<Block, 'icon'>; size?: number }) {
  const tint = chunkTint[block.icon];
  return (
    <View style={[s.icon, { backgroundColor: tint.bg, width: size, height: size, borderRadius: size / 2 }]}>
      <ChunkGlyph icon={block.icon} color={tint.fg} size={size > 24 ? 16 : 14} />
    </View>
  );
}

/** The rail column: a vertical line with an icon, marker or glyph centred on it. `line` trims it at the day's ends. */
export function Rail({ children, line = 'full' }: { children?: ReactNode; line?: 'full' | 'below' | 'above' | 'none' }) {
  return (
    <View style={timeline.axis}>
      {line !== 'none' ? <View style={[timeline.line, line === 'below' && { top: '50%' }, line === 'above' && { bottom: '50%' }]} /> : null}
      {children}
    </View>
  );
}

/** Sun at wake-up, moon at bedtime. */
export function DayMarker({ kind }: { kind: 'wake' | 'bed' }) {
  return <View style={[s.icon, { backgroundColor: kind === 'wake' ? '#FDEBD3' : '#E6E2F7' }]}>{kind === 'wake' ? <Sun /> : <Moon />}</View>;
}

export function CheckButton({ done, current, onPress, label }: { done: boolean; current?: boolean; onPress?: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      // A hold on the tick consumes the press without starting a drag or toggling completion.
      delayLongPress={420}
      onLongPress={() => {}}
      disabled={!onPress}
      hitSlop={12}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      aria-checked={done}
      style={timeline.handle}
    >
      <View style={[s.check, current && s.checkCurrent, done && s.checkDone]}>{done ? <Tick color={colors.ink} /> : null}</View>
    </Pressable>
  );
}

/** Thin elapsed bar under the active row's title. `value` runs from 0 to 1. */
export function Progress({ value, label, text }: { value: number; label: string; text: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={text}
      style={s.track}
    >
      <View style={[s.fill, { width: `${percent}%` }]} />
    </View>
  );
}

/** Folded summary of everything that has already ended today. Tap to open the list. */
export function EarlierSummary({
  blocks,
  open,
  onToggle,
  lines = 1,
}: {
  blocks: Block[];
  open: boolean;
  onToggle: () => void;
  /** Lines the summary may wrap to, more at accessibility text sizes. */
  lines?: number;
}) {
  const done = blocks.filter((b) => b.done).length;
  const notDone = blocks.length - done;
  const parts = [done && `${done} done`, notDone && `${notDone} not done`].filter(Boolean);
  const summary = parts.join(' · ');
  // iOS announces only an expanded state, so it hears the state as a value instead.
  const ios = Platform.OS === 'ios';
  return (
    <Pressable
      onPress={onToggle}
      style={s.esum}
      accessibilityRole="button"
      accessibilityLabel={['Earlier', ...parts].join(', ')}
      accessibilityValue={ios ? { text: open ? 'expanded' : 'collapsed' } : undefined}
      aria-expanded={ios ? undefined : open}
    >
      <View style={s.stack}>
        {blocks.slice(0, 3).map((b, i) => (
          <View key={b.id} style={[s.stackItem, i > 0 && { marginLeft: -7 }]}>
            <ChunkIconCircle block={b} size={24} />
          </View>
        ))}
      </View>
      <Text style={s.esumText} numberOfLines={lines}>
        Earlier <Text style={s.esumMuted}>· {summary}</Text>
      </Text>
      <Chevron color={colors.chevron} dir={open ? 'up' : 'down'} />
    </Pressable>
  );
}

/** Shared measurements keep rows in place when editing starts. */
export const timeline = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  task: { minHeight: 60 },
  time: { width: 46, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 13, color: colors.time, fontVariant: ['tabular-nums'] },
  axis: { width: 28, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center' },
  line: { position: 'absolute', width: 1, top: 0, bottom: 0, backgroundColor: colors.rail },
  name: { flex: 1, color: '#FFF', fontSize: 16, fontFamily: fonts.semibold },
  done: { textDecorationLine: 'line-through', color: colors.muted },
  // Masks the rail behind text glyphs.
  small: { color: colors.muted, fontSize: 14, fontFamily: fonts.medium, backgroundColor: '#000' },
  accent: { color: colors.onDarkAccent },
  handle: { width: 24, alignItems: 'center' },
  action: { fontSize: 15, fontFamily: fonts.bold, color: colors.onDarkAccent, paddingVertical: 12 },
});

const s = StyleSheet.create({
  icon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  check: {
    width: 21,
    height: 21,
    borderRadius: 10.5,
    borderWidth: 1.6,
    borderColor: colors.circle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCurrent: { borderColor: colors.onDarkAccent },
  checkDone: { backgroundColor: colors.onDarkAccent, borderColor: colors.onDarkAccent },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.fill },
  esum: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderColor: '#302D37' },
  stack: { flexDirection: 'row' },
  stackItem: { borderWidth: 2, borderColor: '#fff', borderRadius: 14 },
  esumText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: '#fff' },
  esumMuted: { fontFamily: fonts.medium, color: colors.muted },
});
