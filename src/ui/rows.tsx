import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isDark, skyText } from '../domain/sky.ts';
import { formatClock, formatDuration, type Minutes } from '../domain/time.ts';
import type { Block } from '../domain/types.ts';
import { cardShadow, chunkTint, colors, fonts } from './theme.ts';
import { Chevron, ChunkGlyph, Moon, Sun, Tick } from './icons.tsx';

// Each row is anchored to its own sky colour at its vertical centre.

export function TimeLabel({ at, current, sky }: { at: Minutes; current: boolean; sky: string }) {
  const color = current ? skyText(sky, colors.accent, colors.onDarkAccent) : skyText(sky, colors.ink2, colors.onDark);
  return <Text style={[s.label, { color, fontFamily: current ? fonts.bold : fonts.semibold }]}>{formatClock(at)}</Text>;
}

export function ChunkIconCircle({ block, size = 28 }: { block: Block; size?: number }) {
  const tint = chunkTint[block.icon];
  return (
    <View style={[s.icon, { backgroundColor: tint.bg, width: size, height: size, borderRadius: size / 2 }]}>
      <ChunkGlyph icon={block.icon} color={tint.fg} size={size > 24 ? 16 : 14} />
    </View>
  );
}

export function CheckButton({ done, onPress, label, size = 24 }: { done: boolean; onPress: () => void; label: string; size?: number }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: done }}
      style={[s.check, { width: size, height: size, borderRadius: size / 2 }, done && s.checkDone]}
    >
      {done ? <Tick color="#fff" /> : null}
    </Pressable>
  );
}

type CardProps = { block: Block; current: boolean; progress: number; left: Minutes; onTick: () => void };

export function BlockCard({ block, current, progress, left, onTick }: CardProps) {
  const line = (
    <View style={s.cardLine}>
      <View style={s.name}>
        <Text style={s.title} numberOfLines={1}>
          {block.title}
        </Text>
        <Text style={s.dur}>{formatDuration(block.end - block.start)}</Text>
      </View>
      {current ? <Text style={s.left}>{formatDuration(left)} left</Text> : null}
      <ChunkIconCircle block={block} />
      <CheckButton done={block.done} onPress={onTick} label={block.title} />
    </View>
  );
  if (!current) return <View style={[s.card, cardShadow]}>{line}</View>;
  return (
    <View style={[s.card, s.cardActive]}>
      {line}
      <View style={s.bar}>
        <View style={[s.barFill, { width: `${Math.round(progress * 100)}%` }]} />
      </View>
    </View>
  );
}

/** Dotted free-time row. With `fill` it stretches to take up the rest of the screen. */
export function GapRow({ from, to, fill, sky }: { from: Minutes; to: Minutes; fill: boolean; sky: string }) {
  const dot = isDark(sky) ? '#8C84B8' : '#A9A4B3';
  return (
    <View style={[s.gap, fill && s.gapFill]}>
      {/* In a fill row the dots are taken out of the flow so they never set its height. */}
      <View style={fill ? s.dotsFill : s.dots}>
        {Array.from({ length: fill ? 120 : 3 }, (_, i) => (
          <View key={i} style={[s.dot, { backgroundColor: dot }]} />
        ))}
      </View>
      <Text style={[s.gapText, fill && s.gapTextFill, { color: skyText(sky, colors.muted, colors.onDarkMuted) }]}>
        {formatDuration(to - from)} free
      </Text>
    </View>
  );
}

export function NowRow({ at, until, sky }: { at: Minutes; until: Minutes; sky: string }) {
  return (
    <View style={s.now}>
      <View style={s.pill}>
        <Text style={s.pillText}>{formatClock(at)}</Text>
      </View>
      <Text style={[s.gapText, { color: skyText(sky, colors.muted, colors.onDarkMuted) }]}>
        {formatDuration(until - at)} free until {formatClock(until)}
      </Text>
    </View>
  );
}

export function DayMarker({ kind, at, sky }: { kind: 'wake' | 'bed'; at: Minutes; sky: string }) {
  return (
    <View style={s.marker}>
      <View style={[s.icon, { backgroundColor: kind === 'wake' ? '#FDEBD3' : '#E6E2F7' }]}>{kind === 'wake' ? <Sun /> : <Moon />}</View>
      <Text style={[s.markerText, { color: skyText(sky, colors.ink2, colors.onDark) }]}>{formatClock(at)}</Text>
    </View>
  );
}

/** Folded summary of everything that has already ended today. Tap to open the list. */
export function EarlierSummary({ blocks, open, onToggle }: { blocks: Block[]; open: boolean; onToggle: () => void }) {
  const done = blocks.filter((b) => b.done).length;
  const notDone = blocks.length - done;
  const summary = [done && `${done} done`, notDone && `${notDone} not done`].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onToggle} style={s.esum} accessibilityRole="button" accessibilityState={{ expanded: open }}>
      <View style={s.stack}>
        {blocks.slice(0, 4).map((b, i) => (
          <View key={b.id} style={[s.stackItem, i > 0 && { marginLeft: -7 }]}>
            <ChunkIconCircle block={b} size={24} />
          </View>
        ))}
      </View>
      <Text style={s.esumText} numberOfLines={1}>
        Earlier <Text style={s.esumMuted}>· {summary}</Text>
      </Text>
      <Chevron color={colors.muted} dir={open ? 'up' : 'down'} />
    </Pressable>
  );
}

/** One past block in the opened Earlier list. Not-done blocks can be moved to later today. */
export function EarlierRow({ block, onTick, onLater }: { block: Block; onTick: () => void; onLater?: () => void }) {
  return (
    <View style={s.prow}>
      <Text style={s.prowTime}>
        {formatClock(block.start)}–{formatClock(block.end)}
      </Text>
      <Text style={[s.prowTitle, block.done && s.prowDone]} numberOfLines={1}>
        {block.title}
      </Text>
      {onLater && !block.done ? (
        <Pressable onPress={onLater} style={s.later} hitSlop={6}>
          <Text style={s.laterText}>Later</Text>
        </Pressable>
      ) : (
        <ChunkIconCircle block={block} size={24} />
      )}
      <CheckButton done={block.done} onPress={onTick} label={block.title} size={22} />
    </View>
  );
}

const s = StyleSheet.create({
  label: { paddingLeft: 4, fontSize: 13, lineHeight: 15, fontVariant: ['tabular-nums'] },
  icon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  check: { borderWidth: 1.6, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  checkDone: { backgroundColor: colors.ink },
  card: { backgroundColor: '#fff', borderRadius: 14, paddingVertical: 8, paddingLeft: 14, paddingRight: 12 },
  cardActive: {
    borderWidth: 1.5,
    borderColor: colors.accentLine,
    paddingTop: 6.5,
    paddingBottom: 8.5,
    paddingLeft: 12.5,
    paddingRight: 10.5,
    gap: 7,
    shadowColor: colors.accent,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  cardLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 7, minWidth: 0 },
  title: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.ink, flexShrink: 1 },
  dur: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.muted },
  left: { fontFamily: fonts.bold, fontSize: 13, color: colors.accent },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.accentSoft, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.accentLine },
  gap: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 22, paddingLeft: 12 },
  gapFill: { flex: 1, height: 'auto', minHeight: 22 },
  dots: { width: 4, height: 18, justifyContent: 'space-between' },
  dotsFill: { position: 'absolute', left: 12, top: 2, bottom: 2, width: 4, overflow: 'hidden', gap: 3 },
  dot: { width: 3, height: 3, borderRadius: 1.5, marginLeft: 0.5 },
  gapText: { fontFamily: fonts.medium, fontSize: 13 },
  gapTextFill: { marginLeft: 14 },
  now: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 30, paddingLeft: 4 },
  pill: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontFamily: fonts.bold, fontSize: 12, color: '#fff', fontVariant: ['tabular-nums'] },
  marker: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 30, paddingLeft: 2 },
  markerText: { fontFamily: fonts.bold, fontSize: 13, fontVariant: ['tabular-nums'] },
  esum: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  stack: { flexDirection: 'row' },
  stackItem: { borderWidth: 2, borderColor: '#fff', borderRadius: 14 },
  esumText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  esumMuted: { fontFamily: fonts.medium, color: colors.earlierMuted },
  prow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 40,
    paddingLeft: 14,
    paddingRight: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.74)',
  },
  prowTime: { width: 78, fontFamily: fonts.semibold, fontSize: 12, color: colors.earlierMuted, fontVariant: ['tabular-nums'] },
  prowTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  prowDone: { color: colors.earlierMuted, textDecorationLine: 'line-through' },
  later: { backgroundColor: colors.ink, borderRadius: 12, height: 24, paddingHorizontal: 10, justifyContent: 'center' },
  laterText: { fontFamily: fonts.bold, fontSize: 12, color: '#fff' },
});
