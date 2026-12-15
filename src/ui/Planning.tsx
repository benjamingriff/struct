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
import { ChunkIconCircle, EarlierSummary } from './rows.tsx';
import { Editor, type EditorStart } from './Editor.tsx';
import { useReorder } from './useReorder.ts';
import { Lock, Moon, Sun, Plus } from './icons.tsx';

type Props = {
  header: ReactNode;
  day: Plan;
  chunks: () => Promise<Chunk[]>;
  now: number;
  emptyLabel: string;
  readOnly: boolean;
  save: (blocks: Block[]) => void;
  undo?: () => void;
};
export function Planning({ header, day, now, chunks, emptyLabel, readOnly, save, undo }: Props) {
  const [open, setOpen] = useState(false);
  const [editor, setEditor] = useState<EditorStart | null>(null);
  const { bottom } = useSafeAreaInsets();
  const { earlier, rows } = buildDay(day, now);
  const upcoming = rows.flatMap((r) => (r.kind === 'block' ? [r.block] : []));
  const { scroll, drag, centers, offsetRef, heightRef, grip } = useReorder(upcoming, setEditor);
  const add = () => setEditor({ kind: 'add' });
  const edit = (block: Block) => setEditor({ kind: 'edit', block });
  return (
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
        {earlier.length ? <EarlierSummary blocks={earlier} open={open} onToggle={() => setOpen(!open)} dark /> : null}
        {open &&
          earlier.map((b) => (
            <View style={s.row} key={'past-' + b.id}>
              <Pressable style={[s.row, s.grow]} accessibilityRole="button" disabled={readOnly} onPress={() => edit(b)}>
                <Text style={s.time}>{formatClock(b.start)}</Text>
                <ChunkIconCircle block={b} />
                <Text numberOfLines={1} style={[s.name, b.done && s.done]}>
                  {b.title}
                </Text>
              </Pressable>
              {!locked(b) && !b.done ? (
                <Pressable accessibilityRole="button" disabled={readOnly} onPress={() => setEditor({ kind: 'later', block: b })}>
                  <Text style={s.action}>Later</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        {!day.blocks.length ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{emptyLabel}</Text>
            <Pressable accessibilityRole="button" disabled={readOnly} onPress={add}>
              <Text style={s.action}>＋ Add first block</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => {
            if (r.kind === 'label' || r.kind === 'spacer') return null;
            const at = r.kind === 'block' ? r.block.start : r.kind === 'gap' ? r.from : r.at;
            const block = r.kind === 'block' ? r.block : null;
            const active = block && (block.timing === 'clear' || block.start <= now);
            const accent = active && { color: colors.onDarkAccent };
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
                  style={[s.row, s.grow, block && block.timing !== 'clear' && s.task]}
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
                  <Text style={[s.time, accent]}>{formatClock(at)}</Text>
                  <View style={s.axis}>
                    <View style={s.line} />
                    {block && block.timing !== 'clear' ? (
                      <ChunkIconCircle block={block} />
                    ) : r.kind === 'wake' ? (
                      <View style={[s.marker, { backgroundColor: '#FDEBD3' }]}>
                        <Sun />
                      </View>
                    ) : r.kind === 'bed' ? (
                      <View style={[s.marker, { backgroundColor: '#E6E2F7' }]}>
                        <Moon />
                      </View>
                    ) : (
                      <Text style={[s.small, accent]}>{block ? 'Ⅱ' : '○'}</Text>
                    )}
                  </View>
                  {block ? (
                    <>
                      {block.timing === 'clear' ? (
                        <Text style={[s.small, s.grow, accent]}>{formatDuration(block.end - at)} kept clear</Text>
                      ) : (
                        <>
                          <Text style={[s.name, accent]} numberOfLines={1}>
                            {block.title}
                          </Text>
                          <Text style={s.small}>{formatDuration(block.end - at)}</Text>
                        </>
                      )}
                      {locked(block) ? (
                        <View style={s.handle}>
                          <Lock color={colors.onDarkAccent} />
                        </View>
                      ) : null}
                    </>
                  ) : gap ? (
                    <>
                      <Text style={[s.small, s.grow]}>{formatDuration(gap)} free</Text>
                      <View style={s.handle}>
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
                    <Text numberOfLines={1} style={s.action}>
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
          <Text style={[s.action, !undo && s.disabled]}>↶ Undo</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Add block" disabled={readOnly} onPress={add} style={s.row}>
          <Plus color={colors.onDarkAccent} />
          <Text style={s.action}>Add block</Text>
        </Pressable>
      </View>
      {editor && !readOnly ? <Editor day={day} start={editor} now={now} chunks={chunks} save={save} close={() => setEditor(null)} /> : null}
    </View>
  );
}
const s = StyleSheet.create({
  root: { backgroundColor: '#000', flex: 1 },
  list: { paddingHorizontal: 18, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  task: { minHeight: 60 },
  time: { width: 46, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 13, color: '#C5C1CB', fontVariant: ['tabular-nums'] },
  marker: { width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  axis: { width: 28, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center' },
  line: { position: 'absolute', width: 1, top: 0, bottom: 0, backgroundColor: '#484551' },
  name: { flex: 1, color: '#FFF', fontSize: 16, fontFamily: fonts.semibold },
  done: { textDecorationLine: 'line-through', color: '#AAA5B5' },
  small: { color: '#AAA5B5', fontSize: 14, fontFamily: fonts.medium, backgroundColor: '#000' },
  grow: { flex: 1 },
  handle: { width: 24, alignItems: 'center' },
  action: { fontSize: 15, fontFamily: fonts.bold, color: colors.onDarkAccent, paddingVertical: 12 },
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
