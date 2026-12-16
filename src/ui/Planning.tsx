import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Chunk, Plan } from '../domain/planner.ts';
import type { Block } from '../domain/types.ts';
import { locked } from '../domain/schedule.ts';
import { formatClock, formatDuration } from '../domain/time.ts';
import { buildDay } from '../domain/timeline.ts';
import { colors, fonts } from './theme.ts';
import { ChunkIconCircle, DayMarker, EarlierSummary, Rail, timeline as t } from './rows.tsx';
import { Editor, type EditorStart } from './Editor.tsx';
import { useReorder } from './useReorder.ts';
import { Lock, Plus } from './icons.tsx';

type Props = {
  header: ReactNode;
  day: Plan;
  chunks: () => Promise<Chunk[]>;
  now: number;
  emptyLabel: string;
  readOnly: boolean;
  save: (blocks: Block[]) => void;
  undo?: () => void;
  /** Wraps the timeline in the day swipe handlers. The editor stays outside: on iOS a modal's touches still
   * reach its React parents. */
  swipeable: (timeline: ReactNode) => ReactNode;
};
export function Planning({ header, day, now, chunks, emptyLabel, readOnly, save, undo, swipeable }: Props) {
  const [open, setOpen] = useState(false);
  const [editor, setEditor] = useState<EditorStart | null>(null);
  const { bottom } = useSafeAreaInsets();
  const { earlier, rows } = buildDay(day, now);
  const upcoming = rows.flatMap((r) => (r.kind === 'block' ? [r.block] : []));
  const { scroll, drag, centers, offsetRef, heightRef, grip } = useReorder(upcoming, setEditor);
  const add = () => setEditor({ kind: 'add' });
  const edit = (block: Block) => setEditor({ kind: 'edit', block });
  const timeline = (
    <View style={s.root}>
      <StatusBar style="light" />
      {header}
      <ScrollView
        ref={scroll}
        contentContainerStyle={s.list}
        scrollEnabled={!drag}
        onLayout={(e) => {
          heightRef.current = e.nativeEvent.layout.height;
        }}
        onScroll={(e) => {
          offsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
      >
        {earlier.length ? <EarlierSummary blocks={earlier} open={open} onToggle={() => setOpen(!open)} /> : null}
        {open &&
          earlier.map((b) => (
            <View style={t.row} key={'past-' + b.id}>
              <Pressable style={[t.row, s.grow]} accessibilityRole="button" disabled={readOnly} onPress={() => edit(b)}>
                <Text style={t.time}>{formatClock(b.start)}</Text>
                <ChunkIconCircle block={b} />
                <Text numberOfLines={1} style={[t.name, b.done && t.done]}>
                  {b.title}
                </Text>
              </Pressable>
              {!locked(b) && !b.done ? (
                <Pressable accessibilityRole="button" disabled={readOnly} onPress={() => setEditor({ kind: 'later', block: b })}>
                  <Text style={t.action}>Later</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        {!day.blocks.length ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{emptyLabel}</Text>
            <Pressable accessibilityRole="button" disabled={readOnly} onPress={add}>
              <Text style={t.action}>＋ Add first block</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => {
            const at = r.kind === 'block' ? r.block.start : r.kind === 'gap' ? r.from : r.at;
            const block = r.kind === 'block' ? r.block : null;
            const active = block && (block.timing === 'clear' || block.start <= now);
            const accent = active && t.accent;
            const gap = r.kind === 'gap' ? r.to - at : r.kind === 'now' ? r.until - at : null;
            const moving = drag && drag.id === block?.id;
            const insert = drag && drag.delta !== 0 && (block ? drag.before === block.id : r.kind === 'bed' && drag.before === null);
            return (
              <View
                key={r.key}
                onLayout={
                  block
                    ? (e) => {
                        const { y, height } = e.nativeEvent.layout;
                        centers.current.set(block.id, y + height / 2);
                      }
                    : undefined
                }
                style={[s.wrap, moving && s.moving]}
              >
                {insert ? <View style={s.insert} /> : null}
                <Pressable
                  style={[t.row, s.grow, block && block.timing !== 'clear' && t.task]}
                  disabled={readOnly || (!block && !gap)}
                  accessibilityRole={block || gap ? 'button' : undefined}
                  accessibilityLabel={
                    block
                      ? 'Edit ' + block.title + ', ' + formatClock(at) + (locked(block) ? ', fixed' : '')
                      : gap
                        ? 'Add at ' + formatClock(at)
                        : undefined
                  }
                  onPress={() => (block ? edit(block) : setEditor({ kind: 'add', at }))}
                >
                  <Text style={[t.time, accent]}>{formatClock(at)}</Text>
                  <Rail>
                    {block && block.timing !== 'clear' ? (
                      <ChunkIconCircle block={block} />
                    ) : r.kind === 'wake' || r.kind === 'bed' ? (
                      <DayMarker kind={r.kind} />
                    ) : (
                      <Text style={[t.small, accent]}>{block ? 'Ⅱ' : '○'}</Text>
                    )}
                  </Rail>
                  {block ? (
                    <>
                      {block.timing === 'clear' ? (
                        <Text style={[t.small, s.grow, accent]}>{formatDuration(block.end - at)} kept clear</Text>
                      ) : (
                        <>
                          <Text style={[t.name, accent]} numberOfLines={1}>
                            {block.title}
                          </Text>
                          <Text style={t.small}>{formatDuration(block.end - at)}</Text>
                        </>
                      )}
                      {locked(block) ? (
                        <View style={t.handle}>
                          <Lock color={colors.onDarkAccent} />
                        </View>
                      ) : null}
                    </>
                  ) : gap ? (
                    <>
                      <Text style={[t.small, s.grow]}>{formatDuration(gap)} free</Text>
                      <View style={t.handle}>
                        <Plus color="#AAA5B5" />
                      </View>
                    </>
                  ) : null}
                </Pressable>
                {block && !locked(block) ? (
                  <View
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={'Move ' + block.title}
                    style={s.grip}
                    accessibilityState={{ disabled: readOnly }}
                    {...(readOnly ? {} : grip(block))}
                  >
                    <View style={s.bar} />
                    <View style={s.bar} />
                    <View style={s.bar} />
                  </View>
                ) : null}
                {moving && drag.delta !== 0 ? (
                  <View pointerEvents="none" style={[s.ghost, { transform: [{ translateY: drag.delta }] }]}>
                    <Text numberOfLines={1} style={t.action}>
                      {drag.before ? 'Before ' + upcoming.find((b) => b.id === drag.before)?.title : 'At the end'}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: bottom + 6 }]}>
        <Pressable accessibilityRole="button" disabled={!undo || readOnly} onPress={undo}>
          <Text style={[t.action, !undo && s.disabled]}>↶ Undo</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Add block" disabled={readOnly} onPress={add} style={t.row}>
          <Plus color={colors.onDarkAccent} />
          <Text style={t.action}>Add block</Text>
        </Pressable>
      </View>
    </View>
  );
  return (
    <>
      {swipeable(timeline)}
      {editor && !readOnly ? <Editor day={day} start={editor} now={now} chunks={chunks} save={save} close={() => setEditor(null)} /> : null}
    </>
  );
}
const s = StyleSheet.create({
  root: { backgroundColor: '#000', flex: 1 },
  list: { paddingHorizontal: 18, flexGrow: 1 },
  grow: { flex: 1 },
  disabled: { opacity: 0.38 },
  empty: { margin: 'auto', alignItems: 'center' },
  emptyTitle: { fontSize: 21, fontFamily: fonts.bold, color: '#fff' },
  wrap: { flexDirection: 'row', alignItems: 'stretch' },
  moving: { zIndex: 2 },
  insert: { position: 'absolute', top: 0, height: 2, left: 0, right: 0, backgroundColor: colors.onDarkAccent },
  ghost: { position: 'absolute', top: 4, left: 60, right: 24, backgroundColor: '#272235', paddingHorizontal: 14, borderRadius: 8 },
  grip: {
    ...(Platform.OS === 'web' ? { touchAction: 'none' } : {}),
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
  bar: { width: 15, height: 1.5, borderRadius: 1, marginVertical: 1, backgroundColor: '#AAA5B5' },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: '#34313D',
    paddingHorizontal: 20,
    paddingTop: 6,
  },
});
