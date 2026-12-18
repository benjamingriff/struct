import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { type ViewInstance, Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nudge, type Preview } from '../domain/day.ts';
import { buildDay, type Row } from '../domain/timeline.ts';
import { formatClock, formatDuration, spokenDuration } from '../domain/time.ts';
import { interval } from '../domain/edit.ts';
import { locked } from '../domain/schedule.ts';
import type { Plan } from '../domain/planner.ts';
import type { Block } from '../domain/types.ts';
import { colors, fonts } from './theme.ts';
import { LineIcon, Lock } from './icons.tsx';
import { CheckButton, ChunkIconCircle, DayMarker, EarlierSummary, Progress, Rail, timeline as t } from './rows.tsx';
import { Shorten, type EditorStart } from './Editor.tsx';
import { useReorder, type RowAction } from './useReorder.ts';
import { blockLabel, freeLabel, markerLabel } from './labels.ts';
import { useReduceMotion } from './useReduceMotion.ts';
import { useTextSize } from './textSize.ts';
import type { Bounds } from './targets.ts';

type Props = {
  day: Plan;
  now: number;
  onTick: (id: string) => void;
  readOnly: boolean;
  preview: Preview | null;
  setPreview: (preview: Preview | null) => void;
  emptyLabel: string;
  baseline: Block[] | null;
  edit: (start: EditorStart) => void;
  gestureRef: RefObject<boolean>;
  setHolding: (value: boolean) => void;
  begin: () => void;
  save: (blocks: Block[]) => void;
};

export function DayScreen(props: Props) {
  const { day, now, preview, setPreview, baseline, onTick, readOnly, edit, emptyLabel } = props;
  const { bottom } = useSafeAreaInsets();
  const [earlierOpen, setEarlierOpen] = useState(false);
  const reduceMotion = useReduceMotion();
  // At accessibility text sizes the time joins the duration above the title, which then has the full width.
  const { stacked, scale } = useTextSize();
  const time = [t.time, { width: 46 * scale }];
  const enabled = !preview && !readOnly;
  const { scroll, follow, drag, handlers, cancel, accept, measure, layout, size, scrolled } = useReorder({ ...props, enabled });
  const editing = !!baseline || !!drag;
  const blocks = drag?.move?.blocks ?? preview?.blocks ?? day.blocks;
  const { earlier, rows } = buildDay({ ...day, blocks }, now);
  const original = new Map(baseline?.map((b) => [b.id, b]));
  const bottomSpace = bottom + 16;

  function task(block: Block, r?: Extract<Row, { kind: 'block' }>) {
    const clear = block.timing === 'clear';
    const old = original.get(block.id);
    const changedLength = old && old.end - old.start !== block.end - block.start;
    const was = old && (old.start !== block.start ? formatClock(old.start) : changedLength ? formatDuration(old.end - old.start) : null);
    const spokenWas = was && old && (old.start !== block.start ? was : spokenDuration(old.end - old.start));
    const changed = baseline && (!old || was || old.title !== block.title || old.icon !== block.icon || locked(old) !== locked(block));
    const moving = drag?.source?.id === block.id;
    const source = moving ? drag?.source : undefined;
    const shortened = moving && drag?.move?.kind === 'shorten';
    const accent = shortened ? s.red : (clear || r?.current || moving || !!changed) && t.accent;
    const length = formatDuration(block.end - block.start);
    const remaining = formatDuration(r?.left ?? 0) + ' left';
    const movable = block.start >= now;
    const open = () => edit({ kind: 'edit', block });
    const later = !r && !block.done && !locked(block) && enabled;
    const tickable = !editing && !clear;
    // The rotor's alternatives to the tick, the drag and the Later button.
    const actions: RowAction[] = [
      ...(tickable ? [{ name: 'tick', label: block.done ? 'Mark not done' : 'Mark done', run: () => onTick(block.id) }] : []),
      ...(movable ? [{ name: 'order', label: 'Change order', run: () => edit({ kind: 'positions', block }) }] : []),
      ...(later && !drag ? [{ name: 'later', label: 'Move later', run: () => edit({ kind: 'later', block }) }] : []),
    ];
    return (
      <View style={[s.task, !clear && r && t.task]}>
        {moving && <View pointerEvents="none" style={[s.lift, shortened && s.warning]} />}
        <View
          style={[t.row, s.grow, s.stretch]}
          accessibilityRole="button"
          accessibilityLabel={blockLabel(block, { left: r?.current ? r.left : undefined, was: spokenWas })}
          {...handlers(open, movable ? block : undefined, false, actions)}
        >
          {!stacked && <Text style={[time, accent]}>{formatClock(block.start)}</Text>}
          <Rail>{clear ? <Text style={[t.small, accent]}>Ⅱ</Text> : <ChunkIconCircle block={block} />}</Rail>
          <View style={[s.details, stacked && s.spaced]}>
            {stacked && (
              <Text style={[t.small, s.meta, accent, shortened && s.red]}>
                <Text style={s.metaTime}>{formatClock(block.start)}</Text>
                {clear ? ' · ' + length + ' kept clear' : r ? ' · ' + (r.current && !moving ? remaining : length) : ''}
              </Text>
            )}
            {stacked ? (
              !clear && (
                <Text style={[t.name, r?.current && t.accent, block.done && t.done]} numberOfLines={3}>
                  {block.title}
                </Text>
              )
            ) : (
              <View style={s.mainline}>
                <Text style={[clear ? t.small : t.name, s.grow, (clear || r?.current) && t.accent, block.done && t.done]} numberOfLines={1}>
                  {clear ? length + ' kept clear' : block.title}
                </Text>
                {shortened && source && (
                  <Text style={[t.small, s.transparent]}>
                    <Text style={t.done}>{formatDuration(source.end - source.start)}</Text> →
                  </Text>
                )}
                {r && (!clear || shortened) && (
                  <Text style={[t.small, moving && s.transparent, (r.current || moving || changedLength) && s.left, shortened && s.red]}>
                    {r.current && !moving ? remaining : length}
                  </Text>
                )}
              </View>
            )}
            {r?.current && <Progress value={r.progress} label={block.title} text={clear ? length + ' kept clear' : remaining} />}
            {moving && drag?.move ? (
              <Text style={[s.was, shortened && s.red]}>{interval(block)}</Text>
            ) : was ? (
              <Text style={s.was}>Was {was}</Text>
            ) : null}
          </View>
        </View>
        {later && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Move ' + block.title + ' later'}
            disabled={!!drag}
            onPress={() => edit({ kind: 'later', block })}
          >
            <Text style={t.action}>Later</Text>
          </Pressable>
        )}
        {tickable ? (
          <CheckButton
            done={block.done}
            current={r?.current}
            onPress={!readOnly || preview ? () => onTick(block.id) : undefined}
            label={block.title + ' done'}
          />
        ) : editing && movable ? (
          <View
            accessibilityRole="button"
            accessibilityLabel={'Move ' + block.title}
            style={[s.grip, moving && s.hiddenGrip]}
            {...handlers(() => edit({ kind: 'positions', block }), block, true)}
          >
            {locked(block) ? <Lock color={colors.onDarkAccent} /> : <LineIcon name="grip" color={colors.muted} />}
          </View>
        ) : (
          !moving && <View style={t.handle}>{locked(block) && <Lock color={colors.onDarkAccent} />}</View>
        )}
      </View>
    );
  }

  function row(r: Row) {
    if (r.kind === 'block') return task(r.block, r);
    if (r.kind === 'gap' || r.kind === 'now') {
      const active = r.kind === 'now';
      const at = active ? r.at : r.from;
      const free = formatDuration((active ? r.until : r.to) - at) + ' free';
      return (
        <View
          style={[t.row, active && s.active]}
          accessibilityRole="button"
          accessibilityLabel={freeLabel(at, active ? r.until : r.to, active)}
          accessibilityHint={active ? 'Adds a block' : undefined}
          {...handlers(() => edit({ kind: 'add', at }))}
        >
          {!stacked && <Text style={[time, active && t.accent]}>{formatClock(at)}</Text>}
          <Rail>
            <Text style={t.small}>○</Text>
          </Rail>
          <View style={[s.details, stacked && s.spaced]}>
            <Text style={[t.small, stacked && s.meta, active && t.accent]}>
              {stacked && <Text style={s.metaTime}>{formatClock(at)} · </Text>}
              {free}
            </Text>
            {active && <Progress value={r.progress} label={'Free until ' + formatClock(r.until)} text={free} />}
          </View>
          {active && <View style={t.handle} />}
        </View>
      );
    }
    return <Marker kind={r.kind} at={r.at} line={r.kind === 'wake' ? 'below' : 'above'} stacked={stacked} width={46 * scale} />;
  }

  // Keep the remainder of the same gap mounted as it trades places with the moving block.
  let previous: string | null = null;
  return (
    <View style={s.root}>
      <StatusBar style="light" />
      {preview ? (
        <View style={s.preview}>
          {[-60, -15, 15, 60].map((delta) => (
            <PreviewButton
              key={delta}
              text={(delta < 0 ? '−' : '+') + formatDuration(Math.abs(delta))}
              onPress={() => setPreview(nudge(preview, delta))}
            />
          ))}
          <Text style={s.previewTime}>{formatClock(now)}</Text>
          <PreviewButton text="Live" onPress={() => setPreview(null)} />
        </View>
      ) : null}

      <ScrollView
        ref={scroll}
        scrollEnabled={!drag}
        removeClippedSubviews={false}
        showsVerticalScrollIndicator={false}
        onLayout={layout}
        onContentSizeChange={size}
        onScroll={(e) => scrolled(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        contentContainerStyle={[s.list, { paddingBottom: bottomSpace, minHeight: drag?.minHeight }]}
      >
        {earlier.length > 0 && (
          <EarlierSummary
            blocks={earlier}
            open={earlierOpen}
            lines={stacked ? 2 : 1}
            onToggle={() => !drag && setEarlierOpen(!earlierOpen)}
          />
        )}
        {earlierOpen && earlier.map((b) => <View key={b.id}>{task(b)}</View>)}
        {!blocks.length ? (
          <View style={s.grow} {...handlers()}>
            {now < day.wake && <Marker kind="wake" at={day.wake} stacked={stacked} width={46 * scale} />}
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{emptyLabel}</Text>
            </View>
            <Marker kind="bed" at={day.bed} stacked={stacked} width={46 * scale} />
          </View>
        ) : (
          rows.map((r, i) => {
            if (r.kind === 'block' && r.block.id !== drag?.move?.block.id) previous = r.block.id;
            const gap = r.kind === 'gap' || r.kind === 'now';
            const key = gap ? JSON.stringify(['free', previous]) : r.key;
            return (
              <Slide
                key={key}
                animate={!!drag?.move && !reduceMotion}
                follow={r.kind === 'block' && drag?.source?.id === r.block.id ? follow : undefined}
                measure={(b) => {
                  if (i === 0) measure('top', r.kind === 'wake' ? b.y + b.height : b.y);
                  if (r.kind === 'bed') measure('bottom', b.y);
                  return r.kind === 'block' ? measure('block', b, r.block.id) : 0;
                }}
              >
                {row(r)}
              </Slide>
            );
          })
        )}
        {!!blocks.length && <View style={s.grow} {...handlers()} />}
      </ScrollView>
      {drag?.confirm && drag.source && drag.move && <Shorten source={drag.source} move={drag.move} cancel={cancel} accept={accept} />}
    </View>
  );
}

/** A row that glides to its new place while a drag rearranges the day. Without `animate`, as under Reduce Motion, it snaps there. */
function Slide({
  children,
  measure,
  animate,
  follow,
}: {
  children: ReactNode;
  measure: (box: Bounds) => number;
  animate: boolean;
  follow?: Animated.Value;
}) {
  const ref = useRef<ViewInstance>(null);
  const previous = useRef<number | null>(null);
  const [translateY] = useState(() => new Animated.Value(0));
  const offset = useMemo(() => (follow ? Animated.add(translateY, follow) : translateY), [translateY, follow]);
  // Read untransformed positions before paint. A swap changes position without resizing the row.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const y = node.offsetTop;
    const correction = measure({ y, height: node.offsetHeight });
    const old = previous.current;
    previous.current = y;
    if (animate && old !== null && old !== y) {
      translateY.setValue(old - y + correction);
      Animated.timing(translateY, { toValue: 0, duration: 155, useNativeDriver: Platform.OS !== 'web' }).start();
    } else if (!animate && old !== y) translateY.setValue(0);
  });
  return (
    <Animated.View ref={ref} style={{ zIndex: follow ? 1 : 0, transform: [{ translateY: offset }] }}>
      {children}
    </Animated.View>
  );
}

/** Wake-up or bedtime. Stacked, the time moves from its column to after the marker. */
function Marker({
  kind,
  at,
  line = 'none',
  stacked,
  width,
}: {
  kind: 'wake' | 'bed';
  at: number;
  line?: 'below' | 'above' | 'none';
  stacked: boolean;
  width: number;
}) {
  const time = <Text style={[t.time, stacked ? s.markerTime : { width }]}>{formatClock(at)}</Text>;
  return (
    <View style={t.row} accessible accessibilityLabel={markerLabel(kind, at)}>
      {!stacked && time}
      <Rail line={line}>
        <DayMarker kind={kind} />
      </Rail>
      {stacked && time}
    </View>
  );
}

function PreviewButton({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={s.pbtn}>
      <Text style={s.pbtnText}>{text}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  list: { paddingHorizontal: 18, flexGrow: 1 },
  grow: { flex: 1 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  stretch: { alignSelf: 'stretch' },
  hiddenGrip: { position: 'absolute', right: 0, width: 1, opacity: 0 },
  transparent: { backgroundColor: 'transparent' },
  grip: {
    width: 36,
    alignSelf: 'stretch',
    marginRight: -6,
    marginLeft: -6,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? { touchAction: 'none' } : {}),
  },
  lift: {
    ...StyleSheet.absoluteFill,
    left: -7,
    right: -7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#5F6FB8',
    backgroundColor: '#1A1E33',
  },
  warning: { backgroundColor: '#291416', borderColor: '#FF9186' },
  red: { color: '#FF9186' },
  was: { fontFamily: fonts.medium, color: colors.onDarkAccent, fontSize: 12 },
  // Title (or free time) above its elapsed bar. The row's own minimum height stays put.
  details: { flex: 1, minWidth: 0, gap: 6 },
  mainline: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  // Stacked rows: the time and duration above the title, and a marker's time after it.
  // Never over the rail, so no mask: a lifted row's tint shows through.
  meta: { color: colors.time, paddingVertical: 2, backgroundColor: 'transparent' },
  metaTime: { fontFamily: fonts.bold },
  spaced: { paddingVertical: 8 },
  markerTime: { width: 'auto', textAlign: 'left' },
  active: { minHeight: 50 },
  left: { color: colors.onDarkAccent, fontFamily: fonts.semibold },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 21, color: '#fff' },
  preview: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingBottom: 8 },
  previewTime: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.onDarkAccent,
    minWidth: 56,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  pbtn: { backgroundColor: colors.track, borderRadius: 12, paddingHorizontal: 8, height: 26, justifyContent: 'center' },
  pbtnText: { fontFamily: fonts.semibold, fontSize: 12, color: '#fff' },
});
